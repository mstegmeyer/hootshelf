import { useLocalSearchParams } from "expo-router";
import { ReaderScreen } from "../features/reader/reader-screen.tsx";

export default function ReadRoute() {
  const { bookId, fileId } = useLocalSearchParams<{
    bookId: string;
    fileId: string;
  }>();
  return <ReaderScreen key={`${bookId}:${fileId}`} />;
}
