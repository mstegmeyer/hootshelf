import { actionTimes, formatPath, lendDays } from "@hootshelf/core";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { type Ref, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { type BookDetail, getBook, listLibrary } from "../../data/library.ts";
import { LocalRefusal, lendCopy, undoLend } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { BookCover } from "../books/book-cover.tsx";
import { heldBook, heldCopy } from "../books/removal.ts";
import { NoneBox } from "../books/section.tsx";
import {
  type PersonChoice,
  PersonPicker,
  useChosenName,
} from "../contacts/person-picker.tsx";
import { callServer, errorCode, Unreachable } from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { ChoicePill } from "../shell/choice-pill.tsx";
import { feel } from "../shell/feel.ts";
import { Field, TextButton } from "../shell/form-controls.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { DateField, SheetContent } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { useAction } from "../shell/use-action.ts";
import { useHeld } from "../sync/held.ts";
import { refresh } from "../sync/refresh.ts";
import { queueChange } from "../sync/save-change.ts";
import { ReminderNote } from "./due-day-field.tsx";
import { HouseholdNote } from "./household-note.tsx";
import { useLoanRefusal } from "./refusal.ts";
import { offerLoanReminders } from "./reminders.ts";

const booksShown = 8;
const coverWidth = 50;
/** After "Lena has it" could be read, and the cover has landed. */
const closingMs = 800;
const flight = { delay: 200, duration: 380 };

/**
 * Lends a book: to a face, then until a day. Without a `bookId` it first asks
 * which book.
 */
export function LendPanel() {
  const params = useLocalSearchParams<{
    bookId?: string;
    copyId?: string;
    contactId?: string;
  }>();
  const [bookId, setBookId] = useState(params.bookId);
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState<PersonChoice | null>(
    params.contactId ? { id: params.contactId } : null,
  );
  // No due day until somebody chooses one: it comes with a reminder.
  const [term, setTerm] = useState(0);
  const [pickedDay, setPickedDay] = useState<string>();
  const [note, setNote] = useState<string>();
  if (!bookId) {
    return (
      <WhichBook search={search} onSearch={setSearch} onChoose={setBookId} />
    );
  }
  return (
    <LendBook
      key={bookId}
      bookId={bookId}
      copyId={params.copyId}
      person={person}
      onPerson={setPerson}
      term={term}
      onTerm={setTerm}
      pickedDay={pickedDay}
      onPickedDay={setPickedDay}
      note={note}
      onNote={setNote}
      onOtherBook={params.bookId ? undefined : () => setBookId(undefined)}
    />
  );
}

function WhichBook({
  search,
  onSearch,
  onChoose,
}: {
  search: string;
  onSearch: (search: string) => void;
  onChoose: (bookId: string) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "common"]);
  const userId = useSession().user?.id ?? "";
  const isLargeText = useWindowDimensions().fontScale > largeTextScale;
  const { has } = useHeld();
  const books = useLocalData((db) =>
    listLibrary(db, userId, {
      q: search.trim() || undefined,
      availability: "shelf",
    }),
  )
    .items.filter(({ id }) => !has(heldBook(id)))
    .slice(0, booksShown);

  return (
    <SheetContent
      title={t("lend.whichBook")}
      footer={
        <TextButton
          label={t("common:form.cancel")}
          onPress={() => router.back()}
        />
      }
    >
      <Field
        label={t("pick.search")}
        placeholder={t("pick.placeholder")}
        value={search}
        onChangeText={onSearch}
        returnKeyType="search"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
      />
      {books.length === 0 && <NoneBox text={t("pick.noMatches")} />}
      <View style={styles.books}>
        {books.map((book) => (
          <Pressable
            key={book.id}
            accessibilityRole="button"
            accessibilityLabel={[book.title, book.authors.join(", ")]
              .filter(Boolean)
              .join(", ")}
            onPress={() => onChoose(book.id)}
            style={[styles.book, isLargeText && styles.wideBook]}
          >
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              thumbnailUrl={book.thumbnailUrl}
              size="small"
              width={coverWidth + 14}
            />
          </Pressable>
        ))}
      </View>
    </SheetContent>
  );
}

type Lent = {
  loanId: string;
  name: string;
  title: string;
  dueOn: string | null;
};

/**
 * Takes a loan just made back. The sheet is gone by now: what stops it is said
 * at the bottom.
 */
function useUndoLend() {
  const { t } = useTranslation(["loans", "sync", "common"]);
  return (loanId: string) => {
    const say = (message: string) => showSnackbar({ message, tone: "error" });
    undoLend(localDb, loanId, {
      sync: () => refresh(),
      async remove(id) {
        try {
          await callServer((api) =>
            api.loans[":id"].$delete({ param: { id } }),
          );
        } catch (error) {
          // Refused or deleted elsewhere: there is nothing left to take back.
          if (errorCode(error as Error) !== "not_found") throw error;
        }
        void refresh();
      },
    }).then(
      (outcome) => {
        if (outcome === "returned") say(t("lend.cameBack"));
        if (outcome === "needs-server") say(t("sync:needsServer"));
      },
      (error) =>
        say(
          error instanceof Unreachable
            ? t("sync:needsServer")
            : t("common:errors.generic"),
        ),
    );
  };
}

/** Says that the book is lent, with Undo, once the sheet is gone. */
function useTellLent() {
  const { t } = useTranslation(["loans", "common"]);
  const undo = useUndoLend();
  const lent = useRef<Lent>(null);
  const tell = useRef(() => {});
  useLayoutEffect(() => {
    tell.current = () => {
      const made = lent.current;
      if (!made) return;
      lent.current = null;
      showSnackbar({
        message: t("lend.hasBook", { name: made.name, title: made.title }),
        action: {
          label: t("common:action.undo"),
          onPress: () => undo(made.loanId),
        },
        undoMs: actionTimes.undo,
      });
      void offerLoanReminders(made.dueOn);
    };
  });
  useEffect(() => () => tell.current(), []);
  return lent;
}

function LendBook({
  bookId,
  copyId: askedCopy,
  person,
  onPerson,
  term,
  onTerm: setTerm,
  pickedDay,
  onPickedDay: setPickedDay,
  note,
  onNote: setNote,
  onOtherBook,
}: {
  bookId: string;
  copyId?: string;
  person: PersonChoice | null;
  onPerson: (person: PersonChoice) => void;
  /** Which of the due days, and what else was entered: kept for another book. */
  term: number;
  onTerm: (term: number) => void;
  pickedDay: string | undefined;
  onPickedDay: (day: string) => void;
  note: string | undefined;
  onNote: (note: string) => void;
  onOtherBook?: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "books", "common"]);
  const format = useFormat();
  const navigation = useNavigation();
  const refusalMessage = useLoanRefusal("lend");
  const today = useToday();
  const { has } = useHeld();
  const book = useLocalData((db) => getBook(db, bookId));
  const [copyId, setCopyId] = useState(() => {
    const isThere = (id: string) => !has(heldCopy(id));
    return askedCopy && isThere(askedCopy)
      ? askedCopy
      : book?.copies.find((copy) => !copy.loan && isThere(copy.id))?.id;
  });
  const [hop, setHop] = useState(0);
  const [isLent, setIsLent] = useState(false);
  const name = useChosenName(person);
  const lent = useTellLent();
  const cover = useRef<ViewInstance>(null);
  const face = useRef<ViewInstance>(null);

  const days = lendDays(today);
  const picked = pickedDay ?? days[2];
  const dueOn = term === days.length ? picked : (days[term] ?? null);
  const terms = [
    t("lend.noDay"),
    t("lend.weeks", { count: 2 }),
    t("lend.weeks", { count: 4 }),
    t("lend.pickDay"),
  ];

  const lend = useAction({
    run: async () => {
      if (!person || !name || !copyId || !book) return;
      queueChange((db, actor) => {
        const loanId = lendCopy(db, actor, {
          copyId,
          contact: person,
          startedOn: today,
          dueOn,
          note,
        });
        lent.current = { loanId, name, title: book.title, dueOn };
      });
      setIsLent(true);
    },
    errorMessage(error) {
      if (!(error instanceof LocalRefusal)) return t("common:errors.generic");
      const to = getBook(localDb, bookId)?.copies.find(
        (copy) => copy.id === copyId,
      )?.loan?.contactName;
      return error.code === "copy_lent" && to
        ? t("lend.justLent", { name: to })
        : refusalMessage(error.code);
    },
  });

  useEffect(() => {
    if (!isLent) return;
    const closing = setTimeout(() => {
      if (navigation.isFocused()) navigation.goBack();
    }, closingMs);
    return () => clearTimeout(closing);
  }, [isLent, navigation]);

  const press = () => {
    Keyboard.dismiss();
    if (name) {
      lend.press();
      return;
    }
    setHop(hop + 1);
    feel("failed");
  };

  if (!book) {
    return (
      <SheetContent title={t("copyGone")} footer={null}>
        {null}
      </SheetContent>
    );
  }
  const copies = book.copies.filter(
    (copy) => copy.id === copyId || (!copy.loan && !has(heldCopy(copy.id))),
  );
  const place = copies.find((copy) => copy.id === copyId)?.location;

  return (
    <SheetContent
      lead={
        <Cover
          ref={cover}
          book={book}
          target={face}
          isFlying={isLent}
          onPress={isLent ? undefined : onOtherBook}
        />
      }
      title={t("lend.titleOf", { title: book.title })}
      subtitle={
        place
          ? t("lend.placeKept", { place: formatPath(place.path) })
          : undefined
      }
      footer={
        <>
          {copyId && (
            <ActionButton
              wide
              action={{ ...lend, press }}
              words={{
                idle: name
                  ? t("lend.submitTo", { name })
                  : t(hop > 0 ? "lend.choose" : "lend.lendIt"),
                done: t("lend.has", { name: name ?? "" }),
              }}
            />
          )}
          <ActionReason action={lend} />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <HouseholdNote bookId={bookId} />
      {!copyId && <NoneBox text={t("pick.noCopy")} />}
      {copies.length > 1 && (
        <Choices label={t("lend.whichOne")}>
          {copies.map((copy) => (
            <ChoicePill
              key={copy.id}
              role="radio"
              label={[
                copy.format
                  ? t(`books:copies.formats.${copy.format}`)
                  : t("books:copies.copy"),
                copy.location && formatPath(copy.location.path),
              ]
                .filter(Boolean)
                .join(" · ")}
              selected={copy.id === copyId}
              onPress={() => setCopyId(copy.id)}
            />
          ))}
        </Choices>
      )}
      <PersonPicker
        label={t("lend.who")}
        value={person}
        onChange={onPerson}
        hop={hop}
        chosenRef={face}
      />
      <Choices label={t("lend.when")}>
        {terms.map((label, index) => (
          <ChoicePill
            key={label}
            role="radio"
            label={label}
            selected={index === term}
            onPress={() => setTerm(index)}
          />
        ))}
      </Choices>
      {term === days.length && (
        <DateField
          label={t("edit.dueOn")}
          value={picked}
          onChange={setPickedDay}
          minimumDate={today}
        />
      )}
      <View>
        <Text style={styles.say}>
          {dueOn
            ? t("lend.dueBack", { date: format.day(dueOn) })
            : t("lend.noReminder")}
        </Text>
        {dueOn && <ReminderNote dueOn={dueOn} />}
      </View>
      {note === undefined ? (
        <TextButton label={t("lend.addNote")} onPress={() => setNote("")} />
      ) : (
        <Field
          label={t("lend.note")}
          value={note}
          onChangeText={setNote}
          maxLength={500}
          autoFocus
        />
      )}
    </SheetContent>
  );
}

function Choices({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.group}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.pills}>{children}</View>
    </View>
  );
}

/**
 * The book's cover before the title, which leads back to the books where one
 * was chosen there, and flies into the face of whoever gets it.
 */
function Cover({
  ref,
  book,
  target,
  isFlying,
  onPress,
}: {
  ref: Ref<ViewInstance> & { current: ViewInstance | null };
  book: BookDetail;
  target: { current: ViewInstance | null };
  isFlying: boolean;
  onPress?: () => void;
}) {
  const { t } = useTranslation("loans");
  const isStill = useReducedMotion();
  const [way, setWay] = useState<{ x: number; y: number }>();

  useEffect(() => {
    if (!isFlying || isStill) return;
    ref.current?.measureInWindow((x, y, width, height) => {
      target.current?.measureInWindow((toX, toY, toWidth, toHeight) =>
        setWay({
          x: toX + toWidth / 2 - (x + width / 2),
          y: toY + toHeight / 2 - (y + height / 2),
        }),
      );
    });
  }, [isFlying, isStill, ref, target]);

  const picture = (
    <BookCover
      id={book.id}
      title={book.title}
      authors={book.authors}
      thumbnailUrl={book.thumbnailUrl}
      size="spine"
      width={coverWidth}
    />
  );
  return (
    <View ref={ref} collapsable={false}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("pick.change")}
          onPress={onPress}
        >
          {picture}
        </Pressable>
      ) : (
        picture
      )}
      {way && <Flight way={way}>{picture}</Flight>}
    </View>
  );
}

function Flight({
  way,
  children,
}: {
  way: { x: number; y: number };
  children: React.ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(
      withDelay(flight.delay, withTiming(1, { duration: flight.duration })),
    );
  }, [progress]);
  const motion = useAnimatedStyle(() => {
    const at = progress.get();
    return {
      opacity: at === 1 ? 0 : 1,
      transform: [
        { translateX: way.x * at },
        { translateY: way.y * at },
        { scale: 1 - 0.7 * at },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.flight, motion]}
    >
      {children}
    </Animated.View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    books: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
    book: { width: "25%", alignItems: "center" },
    wideBook: { width: "33.3%" },
    group: { gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    say: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    flight: { position: "absolute", top: 0, left: 0 },
  }),
);
