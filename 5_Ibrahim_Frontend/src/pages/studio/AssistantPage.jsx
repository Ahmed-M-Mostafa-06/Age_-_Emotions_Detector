import AvatarPanel from '../../components/AvatarPanel.jsx';
import ConversationPanel from '../../components/ConversationPanel.jsx';

const pct = (v) => (v == null ? '' : ` · ${Math.round(v * 100)}%`);

export default function AssistantPage({ conv, avatarProps, result }) {
  return (
    <div className="studio-grid assistant-page">
      <div className="studio-col">
        <AvatarPanel {...avatarProps} />
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">What the assistant knows</h2>
          </div>
          <dl className="kv">
            <dt>Last analysis</dt>
            <dd>{result ? (result.source === 'api' ? 'real model' : 'demo (mock) data') : 'none yet'}</dd>
            <dt>Age group</dt>
            <dd>{result?.age?.label ? `${result.age.label}${pct(result.age.confidence)}` : '—'}</dd>
            <dt>Emotion</dt>
            <dd>{result?.emotionMapping?.displayLabel ? `${result.emotionMapping.displayLabel}${pct(result.emotion?.confidence)}` : '—'}</dd>
            <dt>Turns</dt>
            <dd>{conv.turns}</dd>
          </dl>
          <p className="capability-note">Numbers come only from the models. The AI explains and chats — it never changes a prediction.</p>
        </section>
      </div>
      <div className="studio-col">
        <ConversationPanel conv={conv} />
      </div>
    </div>
  );
}
