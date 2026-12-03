import "./TechnicalProblemResults.css";

const wholeKoruna = new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', maximumFractionDigits: 0 });

function TechnicalProblemAnalysis({ analysis }) {
  const { summary, checks, cost, sources } = analysis;
  const amount = cost.min == null ? 'Cenu zatím nelze odhadnout' : `${wholeKoruna.format(cost.min)} až ${wholeKoruna.format(cost.max)}`;
  return <div className="technicalProblemAnalysis" aria-live="polite">
    <h3>Pravděpodobná příčina</h3>
    <p>{summary}</p>
    {checks.length > 0 && <><h4>Co ověřit v servisu</h4><ul>{checks.map((check, index) => <li key={index}>{check}</li>)}</ul></>}
    <h4>Orientační cena opravy</h4>
    <p><strong>{amount}</strong>{cost.reason && <><br />{cost.reason}</>}</p>
    {sources.length > 0 && <details>
      <summary>Zdroje analýzy</summary>
      <ul>{sources.map(({ url, title, purpose }) => <li key={`${purpose}:${url}`}>
        <a href={url} target="_blank" rel="noreferrer">{title || new URL(url).hostname}</a> ({purpose === 'price' ? 'cena' : 'diagnostika'})
      </li>)}</ul>
    </details>}
  </div>;
}

export default function TechnicalProblemResults({ analysis }) {
  if (!analysis) return null;
  if (!Array.isArray(analysis.problems)) return <TechnicalProblemAnalysis analysis={analysis} />;

  return analysis.problems.map((item, index) => (
    <section key={index} aria-label={`Závada ${index + 1}`}>
      <h3>{index + 1}. {item.problem}</h3>
      {item.analysis ? <TechnicalProblemAnalysis analysis={item.analysis} />
        : <p role="status">{item.error}</p>}
    </section>
  ));
}
