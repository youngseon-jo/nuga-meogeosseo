import type { Metadata } from "next";
import { FeedSync } from "@/components/feed-sync";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "누가먹었어",
  description: "모임 비용을 한 번에 넣고 안 먹은 사람만 빼는 정산",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}<FeedSync /></body>
    </html>
  );
}
