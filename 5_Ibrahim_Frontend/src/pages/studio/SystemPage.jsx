import { config } from '../../services/config.js';

const short = (m) => String(m).replace(/^(keras|svm|logreg):models\//, '');

function Row({ k, v }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

export default function SystemPage({ system, conv }) {
  const { backend, relay } = system;
  const h = backend.health;
  const ai = conv.ai || {};
  return (
    <div className="studio-grid">
      <div className="studio-col">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Backend &amp; models</h2>
          </div>
          <dl className="kv">
            <Row k="Backend" v={{ mock: 'mock API (demo)', checking: 'checking…', loading: 'loading models…', online: 'online', offline: 'offline' }[backend.state]} />
            <Row k="API address" v={<code>{config.apiBaseUrl}</code>} />
            <Row k="Age model" v={h ? `${h.age_model}${h.age_members ? ` → ${h.age_members.map(short).join(' + ')}` : ''}` : '—'} />
            <Row k="Emotion model" v={h ? `${h.emotion_model}${h.emotion_members ? ` → ${h.emotion_members.map(short).join(' + ')}` : ''}` : '—'} />
          </dl>
          <p className="capability-note">The models are loaded from the saved files in backend/models — nothing is trained when the app starts.</p>
          <table className="sys-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Served model</th>
                <th>Test macro F1</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Age (teen / adult)</td>
                <td>RoBERTa + BERT + SVM</td>
                <td>0.854 per post · 0.931 per author</td>
              </tr>
              <tr>
                <td>Emotion (+ neutral rule)</td>
                <td>BERT + BiLSTM</td>
                <td>0.971</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">AI assistant (Nour)</h2>
          </div>
          <dl className="kv">
            <Row k="Status" v={ai.state === 'not_configured' ? 'not configured (optional)' : ai.state || '—'} />
            {ai.message && <Row k="Details" v={ai.message} />}
          </dl>
          <p className="capability-note">
            Optional. To enable it put a free Groq or Gemini key in <code>frontend/.env.local</code> (copy of <code>env-local-template.txt</code>), then run
            STOP_AGE_EMOTION.bat and RUN_AGE_EMOTION.bat again. Never share that file.
          </p>
          <div className="btn-row">
            <button type="button" className="btn btn-ghost btn-small" onClick={() => conv.testConnection()}>
              Test AI
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => conv.runDiagnosis()}>
              Diagnose
            </button>
          </div>
        </section>
      </div>

      <div className="studio-col">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Hologram relay</h2>
          </div>
          <dl className="kv">
            <Row k="Relay" v={relay.ok ? 'running' : relay.ok === false ? 'not reachable' : 'checking…'} />
            <Row k="Tablets connected" v={system.displays} />
            <Row k="Network addresses" v={(relay.info?.addresses || []).map((a) => a.address).join(' · ') || '—'} />
          </dl>
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Project</h2>
          </div>
          <dl className="kv">
            <Row k="Ahmed" v="team lead · deep learning (RNN, BiLSTM, BERT, RoBERTa, ensemble)" />
            <Row k="Mariam" v="machine learning (TF-IDF + stylometric → LogReg, SVM, RF, XGBoost)" />
            <Row k="Rahma" v="data preprocessing" />
            <Row k="Menna" v="FastAPI backend" />
            <Row k="Ibrahim" v="frontend, 3D avatar, hologram" />
          </dl>
        </section>
      </div>
    </div>
  );
}
