import type { MetadataRoute } from "next";

// 홈 화면 설치 정보. 색은 app/globals.css의 paper.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "누가먹었어",
    short_name: "누가먹었어",
    description: "모임 비용을 한 번에 넣고 안 먹은 사람만 빼는 정산",
    lang: "ko",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8f7f1",
    theme_color: "#f8f7f1",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
