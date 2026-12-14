import TextInput from '../../components/TextInput.jsx';
import ResultsDashboard from '../../components/ResultsDashboard.jsx';
import AvatarPanel from '../../components/AvatarPanel.jsx';

export default function AnalyzePage({
  text,
  onChange,
  onAnalyze,
  onClear,
  validationError,
  onDismissValidation,
  status,
  result,
  error,
  notice,
  onRetry,
  onDismissError,
  avatarProps,
}) {
  return (
    <div className="studio-grid">
      <div className="studio-col">
        <TextInput
          value={text}
          onChange={onChange}
          onAnalyze={onAnalyze}
          onClear={onClear}
          loading={status === 'loading'}
          validationError={validationError}
          onDismissValidation={onDismissValidation}
        />
        <ResultsDashboard status={status} result={result} error={error} notice={notice} onRetry={onRetry} onDismissError={onDismissError} />
      </div>
      <div className="studio-col">
        <AvatarPanel {...avatarProps} />
      </div>
    </div>
  );
}
