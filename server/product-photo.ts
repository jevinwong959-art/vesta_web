import { BadRequestException } from "@nestjs/common";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { uid } from "./db";

export async function withProductPhoto<T>(
  content: unknown,
  save: (photo: string) => Promise<T>,
): Promise<T> {
  const raw = Buffer.from(
    z
      .string()
      .max(7 * 1024 * 1024)
      .parse(content),
    "base64",
  );
  if (raw.length > 5 * 1024 * 1024) throw new BadRequestException("图片过大");
  let image: Buffer;
  try {
    const input = sharp(raw, { limitInputPixels: 24000000 });
    if (
      !["png", "jpeg", "webp"].includes((await input.metadata()).format || "")
    )
      throw Error();
    image = await input
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp()
      .toBuffer();
  } catch {
    throw new BadRequestException("请选择有效的 JPEG、PNG 或 WebP 图片");
  }
  const folder = resolve(process.env.UPLOAD_DIR || ".local/uploads");
  await mkdir(folder, { recursive: true });
  const photo = uid("IMG") + ".webp";
  const file = resolve(folder, photo);
  await writeFile(file, image, { flag: "wx" });
  try {
    return await save(photo);
  } catch (error) {
    await unlink(file);
    throw error;
  }
}
