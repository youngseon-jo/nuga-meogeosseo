import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// 앱 아이콘: 빈 그릇과 물음표. app/icon.tsx, app/apple-icon.tsx가 쓴다.
export async function appIcon(size: number, scale = 1) {
  const svg = await readFile(join(process.cwd(), "public/bowl.svg"));
  const inner = Math.round(size * scale * 0.8);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#213e20" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img> only */}
        <img src={`data:image/svg+xml;base64,${svg.toString("base64")}`} width={inner} height={inner} alt="" />
      </div>
    ),
    { width: size, height: size },
  );
}
