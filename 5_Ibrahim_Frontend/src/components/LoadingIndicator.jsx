export default function LoadingIndicator({ label = 'Analyzing writing style and emotion…' }) {
  return (
    <div className="loading-indicator" role="status" aria-live="polite">
      <div className="pulse-rings" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p>{label}</p>
    </div>
  );
}
