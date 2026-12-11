import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '@supabase/supabase-js'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { addEntry, compare, dateKey, demoEntries, example, formatDate, getModel, labels, listEntries, removeEntry, supabase } from './data'
import type { Comparison, Entry, Inputs, Report } from './data'
import './style.css'

type Page = 'Overview' | 'Check-in' | 'Simulator' | 'Model'
type Metric = 'Daily_Steps' | 'Sleep_Hours' | 'Workout_Hours' | 'Water_Intake_Liters'
const metrics: Metric[] = ['Daily_Steps', 'Sleep_Hours', 'Workout_Hours', 'Water_Intake_Liters']
const numeric = [
  ['Age', 18, 100, 1], ['Daily_Steps', 0, 100000, 1], ['Workout_Hours', 0, 24, 0.01],
  ['Water_Intake_Liters', 0, 20, 0.01], ['Sleep_Hours', 0, 24, 0.01],
] as const
const iconPaths = {
  pulse: 'M2 12h5l3-7 4 14 3-7h5',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  check: 'M8 4H5v17h14V4h-3M8 3h8v4H8zM8 14l2 2 5-5',
  sliders: 'M4 6h16M4 12h16M4 18h16M8 4v4M15 10v4M10 16v4',
  info: 'M12 11v6m0-10v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
}
function Icon({name}: {name: keyof typeof iconPaths}) {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={iconPaths[name]}/></svg>
}

function Fields({value, onChange}: {value: Inputs; onChange: (value: Inputs) => void}) {
  return <div className="fields">
    {numeric.map(([field, min, max, step]) => <label key={field}>{labels[field]}
      <input type="number" required min={min} max={max} step={step}
        value={Number.isNaN(value[field]) ? '' : value[field]}
        onChange={event => onChange({...value, [field]: event.target.valueAsNumber})}/>
    </label>)}
    <label>{labels.Diet_Type}<select value={value.Diet_Type}
      onChange={event => onChange({...value, Diet_Type: event.target.value as Inputs['Diet_Type']})}>
      <option>Healthy</option><option>Moderate</option><option>Unhealthy</option>
    </select></label>
    <label>{labels.Stress_Level}<select value={value.Stress_Level}
      onChange={event => onChange({...value, Stress_Level: event.target.value as Inputs['Stress_Level']})}>
      <option>Low</option><option>Medium</option><option>High</option>
    </select></label>
  </div>
}

function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [entries, setEntries] = useState<Entry[]>([])
  const [examples, setExamples] = useState(true)
  const [metric, setMetric] = useState<Metric>('Daily_Steps')
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!supabase)
  const [authOpen, setAuthOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [authFeedback, setAuthFeedback] = useState('')
  const [loggedOn, setLoggedOn] = useState(dateKey())
  const [draft, setDraft] = useState<Inputs>(() => ({
    ...example, Age: NaN, Daily_Steps: NaN, Workout_Hours: NaN, Water_Intake_Liters: NaN, Sleep_Hours: NaN,
  }))
  const [baseline, setBaseline] = useState<Inputs>(example)
  const [scenario, setScenario] = useState<Inputs>({...example, Daily_Steps: 9750, Sleep_Hours: 8})
  const [result, setResult] = useState<Comparison | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [modelMessage, setModelMessage] = useState('Connecting to the model service…')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [baselineName, setBaselineName] = useState('Example check-in')
  const requestId = useRef(0)
  const accountId = session?.user.id
  const baselineAccuracy = report?.metrics['Majority baseline'].accuracy.mean
  const servedAccuracy = report?.metrics['Habits and age (served)'].accuracy.mean
  const demo = entries.length === 0 && examples
  const visible = demo ? demoEntries() : entries
  const recent = visible.slice(0, 7).reverse().map(entry => ({
    date: formatDate(entry.logged_on), value: entry.inputs[metric],
  }))
  const chartData = recent.map((point, i) => ({...point, key: String(i), date: point.date}))
  const nav: [Page, keyof typeof iconPaths][] = [['Overview', 'overview'], ['Check-in', 'check'], ['Simulator', 'sliders'], ['Model', 'info']]

  useEffect(() => {
    const client = supabase
    if (!client) return
    const {data} = client.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setAuthReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!authReady) return
    let active = true
    setHistoryLoading(true)
    setEntries([])
    listEntries(accountId)
      .then(data => { if (active) setEntries(sortEntries(data)) })
      .catch(() => { if (active) setError('Unable to load your check-ins.') })
      .finally(() => { if (active) setHistoryLoading(false) })
    return () => { active = false }
  }, [authReady, accountId])

  useEffect(() => {
    getModel().then(data => {
      setReport(data.report)
      setModelMessage(data.available ? '' : 'The API is running. Train the model and restart the service to enable comparisons.')
    }).catch(() => setModelMessage('Unable to connect to the model API.'))
  }, [])

  function navigate(next: Page) {
    setPage(next)
    setError('')
    setNotice('')
    setPendingDelete(null)
  }

  function sortEntries(data: Entry[]) {
    return [...data].sort((a, b) => b.logged_on.localeCompare(a.logged_on))
  }

  function clearComparison() {
    requestId.current += 1
    setResult(null)
  }

  function useEntry(entry: Entry) {
    setBaseline(entry.inputs)
    setScenario({...entry.inputs})
    setBaselineName((demo ? 'Example · ' : 'Logged · ') + formatDate(entry.logged_on))
    clearComparison()
    navigate('Simulator')
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const entry = {id: crypto.randomUUID(), logged_on: loggedOn, inputs: draft}
      await addEntry(entry, accountId)
      setEntries(current => sortEntries([entry, ...current]))
      setDraft({...example, Age: draft.Age, Daily_Steps: NaN, Workout_Hours: NaN, Water_Intake_Liters: NaN, Sleep_Hours: NaN})
      setLoggedOn(dateKey())
      navigate('Overview')
      setNotice('Check-in saved.')
    } catch {
      setError('Unable to save this check-in.')
    } finally {
      setBusy(false)
    }
  }

  async function deleteEntry(id: string) {
    setBusy(true)
    setError('')
    try {
      await removeEntry(id, accountId)
      setEntries(current => current.filter(entry => entry.id !== id))
      setPendingDelete(null)
      setExamples(false)
      setNotice('Check-in deleted.')
    } catch {
      setError('Unable to delete this check-in.')
    } finally {
      setBusy(false)
    }
  }

  async function runComparison(event: FormEvent) {
    event.preventDefault()
    clearComparison()
    const id = requestId.current
    setError('')
    setBusy(true)
    try {
      const response = await compare(baseline, scenario)
      if (id === requestId.current) setResult(response)
    } catch (cause) {
      if (id === requestId.current) setError(cause instanceof Error ? cause.message : 'Comparison failed.')
    } finally {
      setBusy(false)
    }
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    try {
      const {error} = await supabase.auth.signInWithOtp({email, options: {emailRedirectTo: window.location.origin}})
      setAuthFeedback(error ? error.message : 'Check your email for the sign-in link.')
    } catch {
      setAuthFeedback('Unable to send a sign-in link.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="layout">
    <aside>
      <button className="brand" onClick={() => navigate('Overview')}><span className="logo"><Icon name="pulse"/></span> Fitness Habits</button>
      <nav aria-label="Main navigation">{nav.map(([item, icon]) =>
        <button key={item} className={page === item ? 'active' : ''} aria-current={page === item ? 'page' : undefined} onClick={() => navigate(item)}>
          <Icon name={icon}/>{item}</button>)}</nav>
      <div className="account">
        <span className="account-dot" />
        <div><strong>{accountId ? 'Cloud history' : 'Local history'}</strong>
          <small>{accountId ? session?.user.email : 'Saved in this browser'}</small>
          {supabase && <button className="text-button" disabled={busy || !authReady} onClick={async () => {
            if (accountId) {
              const {error} = await supabase?.auth.signOut() ?? {}
              if (error) setError(error.message)
            } else {
              setAuthOpen(!authOpen)
              setAuthFeedback('')
            }
          }}>{accountId ? 'Sign out' : 'Sign in'}</button>}
        </div>
      </div>
    </aside>
    <main>
      {authOpen && !accountId && <form className="panel sign-in" onSubmit={signIn}>
        <label>Email address <input type="email" required value={email} onChange={event => setEmail(event.target.value)}/></label>
        <button className="primary" disabled={busy}>Send sign-in link</button>
        {authFeedback && <p role="status">{authFeedback}</p>}
      </form>}
      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="error" role="alert">{error}</div>}
      {page === 'Overview' && <>
        <header><div><h1>Your activity overview</h1><p>Track your habits and see what changes over time.</p></div>
          <button className="primary" onClick={() => navigate('Check-in')}><Icon name="plus"/> New check-in</button></header>
        {!historyLoading && demo && <div className="demo-banner"><span><strong>Example history</strong> · Save a check-in to start your own.</span>
          <button className="text-button" onClick={() => setExamples(false)}>Hide examples</button></div>}
        {historyLoading ? <section className="panel">Loading check-ins…</section> : visible.length ? <>
          <div className="stats">{metrics.map(item => <button key={item} onClick={() => setMetric(item)} className={item === metric ? 'selected' : ''} aria-pressed={item === metric}>
            <span><Icon name="pulse"/>{labels[item]}</span><strong>{visible[0].inputs[item].toLocaleString()}</strong><small>Latest check-in</small>
          </button>)}</div>
          <section className="panel chart"><div className="section-head"><div><h2>{labels[metric]}</h2><p>Most recent {recent.length} {recent.length === 1 ? 'check-in' : 'check-ins'}</p></div></div>
            <div className="chart-frame" role="img" aria-label={labels[metric] + ': ' + recent.map(x => x.date + ' ' + x.value).join(', ')}>
              <ResponsiveContainer width="100%" height={235}><LineChart data={chartData} margin={{top: 12, right: 20, bottom: 4, left: 6}}>
                <CartesianGrid vertical={false} stroke="#e3e7de" strokeDasharray="4 4"/>
                <XAxis dataKey="key" tickFormatter={key => chartData[Number(key)]?.date ?? ''} tickLine={false} axisLine={false} tick={{fill: '#606b60', fontSize: 12}}/>
                <YAxis tickLine={false} axisLine={false} tick={{fill: '#606b60', fontSize: 12}} width={55}/>
                <Tooltip labelFormatter={key => chartData[Number(key)]?.date ?? ''} formatter={value => [value, labels[metric]]}/>
                <Line type="monotone" dataKey="value" stroke="#28644b" strokeWidth={3} dot={{r: 4, fill: '#28644b'}} activeDot={{r: 6}}/>
              </LineChart></ResponsiveContainer>
            </div>
          </section>
          <section className="panel"><div className="section-head"><h2>Check-in history</h2></div>
            <div className="entry-list">{visible.map(entry => <div key={entry.id} className="entry">
              <div><strong>{formatDate(entry.logged_on)}</strong><small>{entry.inputs.Daily_Steps.toLocaleString()} steps · {entry.inputs.Sleep_Hours} h sleep</small></div>
              {pendingDelete === entry.id ? <div className="actions"><button className="danger" disabled={busy} onClick={() => void deleteEntry(entry.id)}>Confirm delete</button><button className="secondary" disabled={busy} onClick={() => setPendingDelete(null)}>Cancel</button></div>
                : <div className="actions"><button className="secondary" disabled={busy} onClick={() => useEntry(entry)}>Simulate <Icon name="arrow"/></button>
                  {!demo && <button className="text-button" disabled={busy} onClick={() => setPendingDelete(entry.id)}>Delete</button>}</div>}
            </div>)}</div>
          </section>
        </> : <section className="panel empty"><h2>No check-ins yet</h2><p>Your saved habits will appear here.</p><button className="secondary" onClick={() => setExamples(true)}>Show examples</button></section>}
      </>}
      {page === 'Check-in' && <>
        <header><div><h1>New check-in</h1><p>Record your activity and habits.</p></div></header>
        <form className="panel check-in" onSubmit={save}>
          <label className="date-field">Check-in date<input type="date" required max={dateKey()} value={loggedOn} onChange={event => setLoggedOn(event.target.value)}/></label>
          <Fields value={draft} onChange={setDraft}/>
          <button className="primary" disabled={busy || historyLoading}><Icon name="check"/> Save check-in</button>
        </form>
      </>}
      {page === 'Simulator' && <>
        <header><div><h1>Habit simulator</h1><p>Compare two sets of inputs with the same classifier.</p></div></header>
        {modelMessage && <div className="demo-banner" role="status">{modelMessage}</div>}
        {report?.source === 'synthetic' && <div className="demo-banner">Demo model trained on fictional data.</div>}
        {servedAccuracy !== undefined && baselineAccuracy !== undefined && servedAccuracy <= baselineAccuracy &&
          <div className="demo-banner"><span><strong>Educational comparison.</strong> The classifier averaged {(servedAccuracy * 100).toFixed(0)}% accuracy in cross-validation. The majority baseline scored {(baselineAccuracy * 100).toFixed(0)}%.</span></div>}
        <form onSubmit={runComparison}>
          <div className="sim-grid">
            <section className="panel"><h2>Baseline</h2><p>{baselineName}</p><Fields value={baseline} onChange={value => {
              setBaseline(value); setBaselineName('Edited baseline'); clearComparison()
            }}/></section>
            <section className="panel"><h2>Scenario</h2><p>Edit the values you want to compare.</p><Fields value={scenario} onChange={value => {
              setScenario(value); clearComparison()
            }}/></section>
          </div>
          <div className="actions sim-actions"><button className="primary" disabled={busy || !report}><Icon name="sliders"/> {busy ? 'Comparing…' : 'Compare classifications'}</button>
            <button className="secondary" type="button" onClick={() => {setScenario({...baseline}); clearComparison()}}>Copy baseline</button></div>
        </form>
        {result && <section className="panel result" aria-live="polite">
          <h2>{result.baseline.label === result.scenario.label ? 'Same classification' : 'Classification changed'}</h2>
          <p>These labels describe the model’s response to the entered values.</p>
          <div className="sim-grid">{(['baseline', 'scenario'] as const).map(side => <div className="prediction" key={side}>
            <span>{side === 'baseline' ? 'Baseline' : 'Scenario'}</span>
            <strong>{result[side].label === 1 ? 'Fit' : 'Not Fit'}</strong>
            {result[side].outside_training_range.length > 0 && <small>Outside training ranges: {result[side].outside_training_range.map(field => labels[field]).join(', ')}</small>}
          </div>)}</div>
        </section>}
      </>}
      {page === 'Model' && <>
        <header><div><h1>About the model</h1><p>Inspect the training data and evaluation.</p></div></header>
        <section className="panel model-card"><h2>Fit_Status classifier</h2>
          <p>The logistic regression pipeline predicts the dataset’s recorded class for one set of inputs. The original notebook labels class 0 “Not Fit” and class 1 “Fit.” The source does not document how those labels were assigned.</p>
          {report ? <dl><div><dt>Training source</dt><dd>{report.source === 'synthetic' ? 'Fictional demo data' : 'Original notebook dataset'}</dd></div><div><dt>Rows</dt><dd>{report.rows}</dd></div><div><dt>Model version</dt><dd><code>{report.id}</code></dd></div></dl> : <p role="status">{modelMessage}</p>}
        </section>
        {report && <section className="panel"><h2>Cross-validation</h2><p>Mean ± standard deviation across {report.folds} stratified folds.</p>
          <div className="table-wrap"><table><thead><tr><th>Model</th><th>Accuracy</th><th>Balanced accuracy</th></tr></thead>
            <tbody>{Object.entries(report.metrics).map(([name, stats]) => <tr key={name}>
              <th scope="row">{name}</th>{[stats.accuracy, stats.balanced_accuracy].map((stat, i) =>
                <td key={i}>{(stat.mean * 100).toFixed(1)}% ± {(stat.std * 100).toFixed(1)} pp</td>)}
            </tr>)}</tbody>
          </table></div>
          <p>Health score and gender are evaluated separately when available. The simulator uses the habits-and-age model.</p>
        </section>}
      </>}
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)
