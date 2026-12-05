import { useState } from "react";
import { errorText, useTradeLanguage, type TradeError } from "./trade-language";
import type { Entry, Execute } from "./trade-forms";
export function Attachment({
  kind,
  row,
  run,
}: {
  kind: string;
  row: Entry;
  run: Execute;
}) {
  const T = useTradeLanguage();
  const [error, setError] = useState<TradeError | null>(null);
  const files: Entry[] =
    row.attachments ?? (row.attachment ? [row.attachment] : []);
  return (
    <div>
      {files.map((file) => (
        <p key={file.id}>
          <a
            href={
              "/api/v1/trade/" +
              kind +
              "/" +
              row.id +
              "/file?fileId=" +
              encodeURIComponent(file.id)
            }
          >
            {file.name}
          </a>
        </p>
      ))}
      <label>
        {T("附 PDF", "Attach PDF")}{" "}
        <input
          type="file"
          accept="application/pdf"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 5 * 1024 * 1024)
                throw Object.assign(Error("请选择 5MB 内 PDF"), {
                  english: "Choose a PDF up to 5 MB.",
                });
              const content = await new Promise<string>((ok, no) => {
                const reader = new FileReader();
                reader.onload = () => ok(String(reader.result).split(",")[1]);
                reader.onerror = () =>
                  no(
                    Object.assign(Error("文件读取失败，请重新选择。"), {
                      english: "The file could not be read. Select it again.",
                    }),
                  );
                reader.readAsDataURL(file);
              });
              await run(kind === "tasks" ? "task-file" : "trade-file", {
                id: row.id,
                kind,
                name: file.name,
                content,
              });
              setError(null);
            } catch (err) {
              setError(err as TradeError);
            }
          }}
        />
      </label>
      {error && <span role="alert">{errorText(error, T)}</span>}
    </div>
  );
}
