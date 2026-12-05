export default function WinnerList({ winners }) {
  return (
    <ol className="winner-list">
      {winners.map((w, i) => (
        <li key={w}>
          <span className="rank">{i + 1}</span>
          <span className="winner-code">{w}</span>
        </li>
      ))}
    </ol>
  );
}
