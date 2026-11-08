import { useId } from "react";

/** One finite entrance. No pointer listeners, animation frames, or replay. */
export function LoginBrand() {
  const id = useId().replace(/:/g, "");
  return (
    <aside className="login-brand-stage" aria-label="VESTA">
      <div className="brand-signature" data-enter>
        <svg
          className="login-brand-art"
          viewBox="60 60 520 440"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={id + "-left"} x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#82a8ff" />
              <stop offset="1" stopColor="#284cba" />
            </linearGradient>
            <linearGradient id={id + "-right"} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#c5d8ff" />
              <stop offset="1" stopColor="#4879e9" />
            </linearGradient>
            <linearGradient id={id + "-light"}>
              <stop stopColor="white" stopOpacity="0" />
              <stop offset=".5" stopColor="white" stopOpacity=".3" />
              <stop offset="1" stopColor="white" stopOpacity="0" />
            </linearGradient>
            <clipPath id={id + "-clip"}>
              <path d="M94 100H209L320 276 431 100H546L320 458Z" />
            </clipPath>
          </defs>
          <g className="brand-prism">
            <path
              fill="#1c3678"
              d="M94 100 102 112 328 470 320 458ZM546 100 554 112 328 470 320 458Z"
            />
            <path
              fill={"url(#" + id + "-left)"}
              d="M94 100H209L376 368 320 458Z"
            />
            <path
              fill={"url(#" + id + "-right)"}
              d="M431 100H546L320 458 263 367Z"
            />
            <path fill="#618cea" d="M320 276 376 368 320 458 263 367Z" />
            <path
              fill="none"
              stroke="#d9e5ff"
              strokeOpacity=".45"
              d="M94 100H209L320 276 431 100H546M320 276 263 367 320 458"
            />
            <g clipPath={"url(#" + id + "-clip)"}>
              <rect
                className="brand-reflection"
                x="-150"
                y="60"
                width="130"
                height="440"
                fill={"url(#" + id + "-light)"}
              />
            </g>
          </g>
        </svg>
        <span className="brand-wordmark">VESTA</span>
      </div>
    </aside>
  );
}
