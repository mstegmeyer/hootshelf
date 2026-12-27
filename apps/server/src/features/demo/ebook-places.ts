// Where the demo's people are in their e-books, and what they marked there: the
// places are the ones the web reader saved for these files.

import type { EpubPlace, HighlightColour } from "@hootshelf/core";
import { type Member, pride, sherlock, verwandlung } from "./household.ts";

export const readingPlaces: {
  member: Member;
  book: string;
  fraction: number;
  locator: object;
}[] = [
  {
    member: "mara",
    book: pride,
    fraction: 0.16700764027278756,
    locator: {
      href: "OEBPS/6665521781057174039_42671-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      title: "CHAPTER XV.",
      locations: {
        progression: 0.6707317073170732,
        totalProgression: 0.16700764027278756,
      },
    },
  },
  {
    member: "ben",
    book: sherlock,
    fraction: 0.19399751339309687,
    locator: {
      href: "OEBPS/2833362649115037772_1661-h-3.htm.xhtml",
      type: "application/xhtml+xml",
      title: "III. A CASE OF IDENTITY",
      locations: {
        progression: 0.3333333333333333,
        totalProgression: 0.19399751339309687,
      },
    },
  },
  {
    member: "theo",
    book: verwandlung,
    fraction: 0.572736377998268,
    locator: {
      href: "OEBPS/380337140494991823_22367-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      title: "III.",
      locations: {
        progression: 0.6595744680851063,
        totalProgression: 0.572736377998268,
      },
    },
  },
];

/** Highlights, and without a colour bookmarks. */
export const marks: {
  member: Member;
  book: string;
  colour?: HighlightColour;
  note?: string;
  shared?: boolean;
  locator: EpubPlace;
}[] = [
  {
    member: "mara",
    book: pride,
    colour: "yellow",
    locator: {
      href: "OEBPS/6665521781057174039_42671-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      title: "CHAPTER I.",
      locations: {
        progression: 0.007698516854919748,
        totalProgression: 0.002808527149158552,
        byText: true,
      },
      text: {
        before:
          "LIBRARY, WHITEHALL.\n1813.\n\n\n\n\n\nMorning Dress.\nInvented by Mrs Bell 26 Charlotte Street Bedford Square.\nEngraved for No. 72 of La Belle Assemblee 1st July 1815\n\n\n\n\nPRIDE & PREJUDICE.\n\n\n\n\nCHAPTER I.\n\n\n",
        highlight:
          "It is a truth universally acknowledged, that a single man in possession\nof a good fortune, must be in want of a wife.",
        after:
          "\n\nHowever little known the feelings or views of such a man may be on his\nfirst entering a neighbourhood, this truth is so well fixed in the minds\nof the surrounding families, that he is considered as",
      },
    },
  },
  {
    member: "mara",
    book: pride,
    colour: "pink",
    locator: {
      href: "OEBPS/6665521781057174039_42671-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      title: "CHAPTER III.",
      locations: {
        progression: 0.08835722875357607,
        totalProgression: 0.023684993376755746,
        byText: true,
      },
      text: {
        before:
          'very agreeable. Do let me ask my partner to introduce you."\n\n"Which do you mean?" and turning round, he looked for a moment at\nElizabeth, till catching her eye, he withdrew his own and coldly said,\n"',
        highlight: "She is tolerable; but not handsome enough to tempt me",
        after:
          "; and I am in no\nhumour at present to give consequence to young ladies who are slighted\nby other men. You had better return to your partner and enjoy her\nsmiles, for you are wasting your time with me",
      },
    },
  },
  {
    member: "mara",
    book: pride,
    colour: "green",
    locator: {
      href: "OEBPS/6665521781057174039_42671-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      title: "CHAPTER V.",
      locations: {
        progression: 0.16344247802188752,
        totalProgression: 0.04311890985821562,
        byText: true,
      },
      text: {
        before:
          'fine a young man, with family, fortune, every thing in his favour,\nshould think highly of himself. If I may so express it, he has a right\nto be proud."\n\n"That is very true," replied Elizabeth, "and ',
        highlight:
          "I could easily forgive\nhis pride, if he had not mortified mine.",
        after:
          '"\n\n"Pride," observed Mary, who piqued herself upon the solidity of her\nreflections, "is a very common failing I believe. By all that I have\never read, I am convinced that it is very common indeed',
      },
    },
  },
  {
    member: "mara",
    book: pride,
    colour: "yellow",
    locator: {
      href: "OEBPS/6665521781057174039_42671-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      title: "CHAPTER XI.",
      locations: {
        progression: 0.49861898930883575,
        totalProgression: 0.12987086700523262,
        byText: true,
      },
      text: {
        before:
          'by the attempt to be\namused with her own book, which she had only chosen because it was the\nsecond volume of his, she gave a great yawn and said, "How pleasant it\nis to spend an evening in this way! ',
        highlight: "I declare after all there is no\nenjoyment like reading!",
        after:
          ' How much sooner one tires of any thing than of a\nbook!—When I have a house of my own, I shall be miserable if I have not\nan excellent library."\n\nNo one made any reply. She then yawned again, threw',
      },
    },
  },
  {
    member: "mara",
    book: pride,
    locator: {
      href: "OEBPS/6665521781057174039_42671-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      locations: {
        progression: 0.6421013326890447,
        totalProgression: 0.16700764027278756,
        byText: true,
      },
      text: {
        before:
          "after assuring them that he bore his\nyoung cousin no ill will, and should never resent her behaviour as any\naffront, seated himself at another table with Mr. Bennet, and prepared\nfor backgammon.\n\n\n\n\n",
        highlight:
          "CHAPTER XV.\n\n\nMr. Collins was not a sensible man, and the deficiency of nature had\nbeen but little a",
        after:
          "ssisted by education or society; the greatest part of\nhis life having been spent under the guidance of an illiterate and\nmiserly father; and though he belonged to one of the universities, he\nhad",
      },
    },
  },
  {
    member: "ben",
    book: sherlock,
    colour: "blue",
    shared: true,
    locator: {
      href: "OEBPS/2833362649115037772_1661-h-1.htm.xhtml",
      type: "application/xhtml+xml",
      title: "I.",
      locations: {
        progression: 0.13001350511264978,
        totalProgression: 0.018384257653044807,
        byText: true,
      },
      text: {
        before:
          "I am\nbaffled until you explain your process. And yet I believe that my eyes are as\ngood as yours.”\n\n\n“Quite so,” he answered, lighting a cigarette, and throwing himself\ndown into an armchair. “",
        highlight: "You see, but you do not observe.",
        after:
          " The distinction\nis clear. For example, you have frequently seen the steps which lead up from\nthe hall to this room.”\n\n\n“Frequently.”\n\n\n“How often?”\n\n\n“Well, some hundreds of times.”\n\n\n“Then how many",
      },
    },
  },
  {
    member: "ben",
    book: sherlock,
    colour: "yellow",
    locator: {
      href: "OEBPS/2833362649115037772_1661-h-1.htm.xhtml",
      type: "application/xhtml+xml",
      title: "I.",
      locations: {
        progression: 0.16058222041201312,
        totalProgression: 0.020843815032301906,
        byText: true,
      },
      text: {
        before:
          "Be in your chamber then at\nthat hour, and do not take it amiss if your visitor wear a mask.”\n\n\n“This is indeed a mystery,” I remarked. “What do you imagine\nthat it means?”\n\n\n“I have no data yet. ",
        highlight: "It is a capital mistake to theorise before one has\ndata.",
        after:
          " Insensibly one begins to twist facts to suit theories, instead of\ntheories to suit facts. But the note itself. What do you deduce from it?”\n\n\nI carefully examined the writing, and the paper upon",
      },
    },
  },
  {
    member: "ben",
    book: sherlock,
    colour: "yellow",
    note: "Good advice for finding bugs, too.",
    shared: true,
    locator: {
      href: "OEBPS/2833362649115037772_1661-h-3.htm.xhtml",
      type: "application/xhtml+xml",
      title: "III. A CASE OF IDENTITY",
      locations: {
        progression: 0.34801808432341497,
        totalProgression: 0.19509574052802503,
        byText: true,
      },
      text: {
        before:
          "between us. That will just show you how fond he was of me,\nMr. Holmes, and the little things that he would think of.”\n\n\n“It was most suggestive,” said Holmes. “It has long been an\naxiom of mine that ",
        highlight: "the little things are infinitely the most important",
        after:
          ". Can you\nremember any other little things about Mr. Hosmer Angel?”\n\n\n“He was a very shy man, Mr. Holmes. He would rather walk with me in the\nevening than in the daylight, for he said that he hated",
      },
    },
  },
  {
    member: "theo",
    book: verwandlung,
    colour: "yellow",
    note: "Der beste erste Satz, den ich kenne.",
    shared: true,
    locator: {
      href: "OEBPS/380337140494991823_22367-h-0.htm.xhtml",
      type: "application/xhtml+xml",
      title: "I.",
      locations: {
        progression: 0.009065670835073581,
        totalProgression: 0.011748310756274302,
        byText: true,
      },
      text: {
        before:
          "DIE\nVERWANDLUNG\nVON\nFRANZ KAFKA\nKURT WOLFF VERLAG\nLEIPZIG\nBÜCHEREI »DER JÜNGSTE TAG« BAND 22/23\nGEDRUCKT BEI DIETSCH & BRÜCKNER • WEIMAR\nCOPYRIGHT KURT WOLFF VERLAG • LEIPZIG. 1917\nI.\n",
        highlight:
          "Als Gregor Samsa eines Morgens aus unruhigen\nTräumen erwachte, fand er sich in seinem\nBett zu einem ungeheueren Ungeziefer verwandelt.",
        after:
          "\nEr lag auf seinem panzerartig harten Rücken\nund sah, wenn er den Kopf ein wenig hob, seinen\ngewölbten, braunen, von bogenförmigen Versteifungen\ngeteilten Bauch, auf dessen Höhe sich die Bettdecke",
      },
    },
  },
];
