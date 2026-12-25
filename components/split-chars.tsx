interface SplitCharsProps {
  text: string;
}

/** Splits text into animatable letters while screen readers still get the whole word. */
export function SplitChars({ text }: SplitCharsProps) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(" ").map((word, wordIndex) => (
          <span key={`${word}-${wordIndex}`}>
            {wordIndex > 0 ? " " : null}
            <span className="inline-block whitespace-nowrap">
              {word.split("").map((char, index) => (
                <span
                  key={`${char}-${index}`}
                  data-char={char}
                  className="relative inline-block"
                >
                  {char}
                </span>
              ))}
            </span>
          </span>
        ))}
      </span>
    </>
  );
}
