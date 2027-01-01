import {
  createContext,
  type ReactElement,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  Platform,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { ScreenGround } from "./card.ts";
import {
  besideColumn,
  besideMargin,
  pageMargin,
  sheetMargin,
} from "./layout.ts";
import { PaneWidthProvider, usePaneWidth } from "./pane-width.tsx";

export const isPad = Platform.OS === "ios" && Platform.isPad;

type Sides = { left: number; right: number };

const WindowSides = createContext<Sides>({ left: 0, right: 0 });

const PageSides = createContext<Sides>({ left: 0, right: 0 });

/**
 * For what a page shows from edge to edge, as the colour around a book: how far
 * the page's own padding keeps it from the window's sides. What reaches there
 * lies under the system's bar.
 */
export const PageSidesProvider = PageSides.Provider;

export const usePageSides = () => useContext(PageSides);

const SheetSides = createContext<Sides>({ left: 0, right: 0 });
const CardHeight = createContext(0);

/** The height of an iPad's card around this; 0 where a sheet or a page reaches the lower edge. */
export const useCardHeight = () => useContext(CardHeight);

/**
 * The `screenLayout` of a stack, which keeps its screens clear of what the
 * system draws over the window's sides: the iPhone Duo has its tab bar, clock
 * and buttons there. It also tells the cards on a page what they stand on.
 */
export function sideSpace({
  route,
  options,
  children,
}: {
  route: { name: string };
  options: { presentation?: string; contentStyle?: StyleProp<ViewStyle> };
  children: ReactElement;
}): ReactElement {
  // The tab bar belongs at the side; the stack in each tab spaces its pages.
  if (route.name === "(tabs)") return <Window>{children}</Window>;
  switch (options.presentation) {
    // The reader and the scanners fill the window and place their controls, as
    // a bubble does over the page.
    case "fullScreenModal":
    case "transparentModal":
      return children;
    // Not padded here, because iOS stretches a scroll view over its whole
    // sheet: the content takes `useSheetSides`.
    case "formSheet":
      return <MeasuredSheet>{children}</MeasuredSheet>;
    case "modal":
      return (
        <MeasuredSheet>
          <ModalBody>{children}</ModalBody>
        </MeasuredSheet>
      );
    default:
      return (
        <ScreenGround.Provider
          value={StyleSheet.flatten(options.contentStyle)?.backgroundColor}
        >
          <Page>{children}</Page>
        </ScreenGround.Provider>
      );
  }
}

function Window({ children }: { children: ReactNode }) {
  return (
    <WindowSides.Provider value={useSafeAreaInsets()}>
      {children}
    </WindowSides.Provider>
  );
}

/**
 * Goes around a tab's pages. Once the iPhone Duo was folded, iOS tells the
 * tabs that nothing covers their sides, while the window still knows.
 */
export function TabSides({ children }: { children: ReactNode }) {
  const window = useContext(WindowSides);
  const insets = useSafeAreaInsets();
  const left = Math.max(insets.left, window.left);
  const right = Math.max(insets.right, window.right);
  return (
    <SafeAreaInsetsContext.Provider value={{ ...insets, left, right }}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}

/** Whether clock and buttons stand in a bar at the side, as on the iPhone Duo. */
export function useHasSideBar() {
  const { left, right } = useSafeAreaInsets();
  return (
    process.env.EXPO_OS === "ios" &&
    besideMargin(Math.max(left, right), pageMargin) > 0
  );
}

/**
 * Header options for a stack with `sideSpace`. iOS draws the band under a
 * scrolled header only as wide as the page's list, so beside a side bar it
 * would end in the open; there it fades out instead.
 */
export function useHeaderEdge() {
  const hasSideBar = useHasSideBar();
  return {
    scrollEdgeEffects: { top: hasSideBar ? "soft" : "automatic" },
  } as const;
}

function Page({ children }: { children: ReactNode }) {
  const { left, right } = useSafeAreaInsets();
  const windowWidth = useWindowDimensions().width;
  const paddingLeft = besideMargin(left, pageMargin);
  const paddingRight = besideMargin(right, pageMargin);
  return (
    <PageSidesProvider value={{ left: paddingLeft, right: paddingRight }}>
      <PaneWidthProvider value={windowWidth - paddingLeft - paddingRight}>
        <View style={[styles.fill, { paddingLeft, paddingRight }]}>
          {children}
        </View>
      </PaneWidthProvider>
    </PageSidesProvider>
  );
}

function ModalBody({ children }: { children: ReactNode }) {
  return <View style={[styles.fill, useSheetSides()]}>{children}</View>;
}

/**
 * A sheet has side space of its own: on the unfolded iPhone Duo it stands
 * clear of the bar that covers the window's side.
 */
function MeasuredSheet({ children }: { children: ReactNode }) {
  const [sides, setSides] = useState<Sides>(useSafeAreaInsets());
  const [cardHeight, setCardHeight] = useState(0);
  return (
    <SheetSides.Provider value={sides}>
      <CardHeight.Provider value={cardHeight}>{children}</CardHeight.Provider>
      {/* Last, because iOS looks for the sheet's scroll view in front. In a
          view, because on Android the provider itself would take the touches. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <SafeAreaProvider>
          <ReportSides onChange={setSides} />
          {isPad && <ReportCard onChange={setCardHeight} />}
        </SafeAreaProvider>
      </View>
    </SheetSides.Provider>
  );
}

function ReportSides({ onChange }: { onChange: (sides: Sides) => void }) {
  const { left, right } = useSafeAreaInsets();
  useEffect(() => onChange({ left, right }), [left, right, onChange]);
  return null;
}

function ReportCard({ onChange }: { onChange: (height: number) => void }) {
  const { width, height } = useSafeAreaFrame();
  // In a narrow window of the iPad a sheet fills its width, as on a phone.
  const cardHeight = width < useWindowDimensions().width ? height : 0;
  useEffect(() => onChange(cardHeight), [cardHeight, onChange]);
  return null;
}

/**
 * The padding that keeps a sheet's content clear of the system's side bar.
 * `own` is the side padding that the padded view has anyway, which this
 * replaces; without it, the view's children bring the sheet's margin.
 */
export function useSheetSides(own = 0) {
  const { left, right } = useContext(SheetSides);
  return {
    paddingLeft: own + besideMargin(left, sheetMargin),
    paddingRight: own + besideMargin(right, sheetMargin),
  };
}

/**
 * The side padding of a `readableColumn` card in a `fullScreenModal`. `own` is
 * what the card has where the system leaves it free.
 */
export function useCardSides(own: number) {
  const { left, right } = useSafeAreaInsets();
  const width = usePaneWidth();
  return {
    paddingLeft: Math.max(besideColumn(left, width), own),
    paddingRight: Math.max(besideColumn(right, width), own),
  };
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
