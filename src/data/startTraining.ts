import { accountDatabase, addAccountExercise, createAccountSession } from './accountTraining'
import { recordsFromTemplate, defaultWarmupSets } from '../lib/templateWorkout'
import { localNoonOf, toLocalDateKey } from '../lib/date'
import { clampRestSeconds } from '../lib/rest'
import type { ExerciseRecord, TemplateItem } from '../types'

export async function startTraining(account: string, name: string, items: TemplateItem[] = [], kind: 'STRENGTH' | 'AEROBIC' | 'REST' = 'STRENGTH'): Promise<string> {
  const database = accountDatabase(account)
  const active = await database.sessions.filter(row => !row.cancelled && !row.session.finished).first()
  if (active) return active.id
  const definitions = await database.exercises.toArray()
  const mapped: TemplateItem[] = []
  for (const item of items) {
    let exercise = definitions.find(row => row.id === item.exerciseId) ?? definitions.find(row => row.name === item.exerciseName)
    if (!exercise) {
      exercise = { id: crypto.randomUUID(), name: item.exerciseName, bodyPart: '未知', restSeconds: clampRestSeconds(item.restSeconds), synced: false, intent: '' }
      await addAccountExercise(account, exercise); definitions.push(exercise)
    }
    mapped.push({ ...item, exerciseId: exercise.id, warmupSets: item.warmupSets ?? defaultWarmupSets(exercise.name) })
  }
  const exercises: ExerciseRecord[] = recordsFromTemplate(mapped, definitions)
  const id = crypto.randomUUID(), rest = kind === 'REST'
  await createAccountSession(account, { id, date: rest ? localNoonOf(toLocalDateKey(new Date())).toISOString() : new Date().toISOString(), templateName: name,
    duration: 0, exercises, finished: rest, ...(rest ? {} : { startTime: Date.now(), aerobic: kind === 'AEROBIC' }) })
  return id
}
