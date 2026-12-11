import { createClient } from '@supabase/supabase-js'

export type Inputs = {
  Age: number
  Daily_Steps: number
  Workout_Hours: number
  Water_Intake_Liters: number
  Sleep_Hours: number
  Diet_Type: 'Healthy' | 'Moderate' | 'Unhealthy'
  Stress_Level: 'Low' | 'Medium' | 'High'
}
export type Entry = { id: string; logged_on: string; inputs: Inputs }
type Stat = { mean: number; std: number }
export type Report = {
  id: string
  source: 'synthetic' | 'notebook-dataset'
  rows: number
  folds: number
  target: string
  metrics: Record<string, { accuracy: Stat; balanced_accuracy: Stat }>
}
type Prediction = { label: 0 | 1 | null; outside_training_range: (keyof Inputs)[] }
export type Comparison = {
  baseline: Prediction
  scenario: Prediction
  model_id: string
  cohort: {
    age: number
    sample_size: number
    benchmarks: Partial<Record<keyof Inputs, {median: number; count: number}>>
    accuracy: number | null
    baseline_accuracy: number | null
  }
}

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export let supabase = url && key ? createClient(url, key) : null

export let githubEnabled = false

export async function configureAuth() {
  try {
    let authUrl = url
    let authKey = key
    if (!supabase) {
      const config = await api<{supabase_url: string; supabase_key: string}>('config', {signal: AbortSignal.timeout(4000)})
      authUrl = config.supabase_url
      authKey = config.supabase_key
      if (authUrl && authKey) supabase = createClient(authUrl, authKey)
    }
    if (!authUrl || !authKey) return
    const settings = await fetch(new URL('/auth/v1/settings', authUrl), {
      headers: {apikey: authKey}, signal: AbortSignal.timeout(4000),
    })
    if (settings.ok) githubEnabled = (await settings.json()).external?.github === true
  } catch {
    // Keep the site usable if cloud configuration cannot be reached.
  }
}

export const labels: Record<keyof Inputs, string> = {
  Age: 'Age', Daily_Steps: 'Daily steps', Workout_Hours: 'Workout (hours)',
  Water_Intake_Liters: 'Water (liters)', Sleep_Hours: 'Sleep (hours)',
  Diet_Type: 'Diet category', Stress_Level: 'Stress level',
}

export const example: Inputs = {
  Age: 29, Daily_Steps: 7400, Workout_Hours: 1, Water_Intake_Liters: 2.2,
  Sleep_Hours: 7.2, Diet_Type: 'Moderate', Stress_Level: 'Medium',
}

export function dateKey(date = new Date()) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  return parts.map(part => String(part).padStart(2, '0')).join('-')
}

export function formatDate(value: string) {
  return new Date(value + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric'})
}

export function demoEntries(): Entry[] {
  return [5100, 8300, 6900, 10100, 7650, 9500, 8200].map((steps, i) => {
    const date = new Date()
    date.setDate(date.getDate() - 6 + i)
    return {
      id: 'example-' + i, logged_on: dateKey(date),
      inputs: { ...example, Daily_Steps: steps, Sleep_Hours: [6.1, 7.2, 6.8, 7.6, 7.1, 8.3, 7.4][i] },
    }
  }).reverse()
}

const storageKey = 'fitness-habits-check-ins-v1'

export async function listEntries(accountId?: string): Promise<Entry[]> {
  if (accountId && supabase) {
    const {data, error} = await supabase.from('check_ins').select('id,logged_on,inputs')
      .eq('user_id', accountId).order('logged_on', {ascending: false}).order('created_at', {ascending: false})
    if (error) throw error
    return data
  }
  return JSON.parse(localStorage.getItem(storageKey) || '[]')
}

export async function addEntry(entry: Entry, accountId?: string) {
  if (accountId && supabase) {
    const {error} = await supabase.from('check_ins').insert({...entry, user_id: accountId})
    if (error) throw error
  } else {
    const entries = await listEntries()
    localStorage.setItem(storageKey, JSON.stringify([entry, ...entries]))
  }
}

export async function removeEntry(id: string, accountId?: string) {
  if (accountId && supabase) {
    const {error} = await supabase.from('check_ins').delete().eq('user_id', accountId).eq('id', id)
    if (error) throw error
  } else {
    const entries = await listEntries()
    localStorage.setItem(storageKey, JSON.stringify(entries.filter(entry => entry.id !== id)))
  }
}

async function api<T>(route: string, options?: RequestInit): Promise<T> {
  const origin = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
  const response = await fetch(origin + '/api/' + route, options)
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const detail = data?.detail
    if (typeof detail === 'string') throw new Error(detail)
    throw new Error(response.status === 422 ? 'Check the values in both sets of inputs.' : 'The model service is unavailable.')
  }
  return response.json()
}

export function getModel() {
  return api<{available: boolean; report: Report | null}>('model')
}

export function compare(baseline: Inputs, scenario: Inputs) {
  return api<Comparison>('compare', {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({baseline, scenario})})
}
