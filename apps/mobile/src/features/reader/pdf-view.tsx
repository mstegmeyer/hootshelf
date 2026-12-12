import { requireNativeView } from "expo";
import type { Ref } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import type { OutlineEntry } from "../../data/pdf-pages.ts";

export type PdfHitPage = {
  hits: { page: number; before: string; match: string; after: string }[];
  more: boolean;
  total: number;
  supported: boolean;
};

export type PdfViewHandle = {
  goToPage(page: number): Promise<void>;
  search(query: string): Promise<PdfHitPage>;
  searchMore(): Promise<PdfHitPage>;
  cancelSearch(): Promise<void>;
};

export type PdfViewProps = {
  ref?: Ref<PdfViewHandle>;
  style?: StyleProp<ViewStyle>;
  uri: string;
  startPage: number;
  columns: 1 | 2;
  pageColor: string;
  insetTop: number;
  insetBottom: number;
  onLoad(event: {
    nativeEvent: { pageCount: number; outline: OutlineEntry[] };
  }): void;
  /** `link` is true only when a tap on a link in the PDF led to the spread. */
  onPageChange(event: {
    nativeEvent: { first: number; last: number; link: boolean };
  }): void;
  onCenterTap(): void;
  onError(): void;
};

/** PDFKit's view from `modules/pdf-reader`, iOS only: imported by `pdf-engine.tsx` alone. Pages are indexes from 0. */
export const PdfView = requireNativeView<PdfViewProps>("PdfReader");
