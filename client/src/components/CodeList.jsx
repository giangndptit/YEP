import { useEffect, useRef } from 'react';

export default function CodeList({ codes, highlight = null }) {
  const meRef = useRef(null);
  const scrolled = useRef(false);

  useEffect(() => {
    if (!scrolled.current && meRef.current) {
      meRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
      scrolled.current = true;
    }
  });

  return (
    <ul className="code-list">
      {codes.map((c) => (
        <li
          key={c}
          ref={c === highlight ? meRef : null}
          className={c === highlight ? 'code is-me' : 'code'}
        >
          {c}
        </li>
      ))}
    </ul>
  );
}
