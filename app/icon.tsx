import { appIcon } from "@/lib/app-icon";

// 탭 아이콘(48)과 홈 화면 아이콘(192·512). 설치 정보는 app/manifest.ts.
export function generateImageMetadata() {
  return [48, 192, 512].map((n) => ({ id: String(n), size: { width: n, height: n }, contentType: "image/png" }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  const size = Number(await id);
  // 512px 아이콘은 Android의 원형 마스크 안에 그림이 들어오도록 여백을 둔다.
  return appIcon(size, size === 512 ? 0.76 : 1);
}
