import { DEFAULT_EXERCISES, DEFAULT_TEMPLATES } from '../db'
import { accountDatabase, addAccountExercise } from './accountTraining'
import { accountTemplates, saveAccountTemplate, syncResources } from './accountResources'
import { syncTraining } from '../sync/trainingSync'

const running = new Set<string>()

/**
 * Seeds a fresh per-account copy of the standard exercise library and default templates
 * only when a brand-new account has zero exercises and zero templates on the server.
 */
export async function ensureAccountDefaults(account: string): Promise<boolean> {
  if (running.has(account)) return false
  running.add(account)
  try {
    const db = accountDatabase(account)
    if ((await db.meta.get('defaults-seeded'))?.value === 'true') return false

    const [existingExercises, existingTemplates] = await Promise.all([
      db.exercises.toArray(),
      accountTemplates(account),
    ])
    const activeExercises = existingExercises.filter(ex => !ex.archived)
    if (activeExercises.length > 0 || existingTemplates.length > 0) {
      await db.meta.put({ key: 'defaults-seeded', value: 'true' })
      return false
    }

    const idMap = new Map<string, string>()
    for (const ex of DEFAULT_EXERCISES) {
      const id = crypto.randomUUID()
      idMap.set(ex.id, id)
      await addAccountExercise(account, {
        id,
        name: ex.name,
        bodyPart: ex.bodyPart,
        createdAt: Date.now(),
      })
    }

    // Build 6 clean default templates (combining biceps & triceps into 手臂训练)
    const biceps = DEFAULT_TEMPLATES.find(t => t.id === 'tpl-biceps')
    const triceps = DEFAULT_TEMPLATES.find(t => t.id === 'tpl-triceps')
    const sixTemplates = DEFAULT_TEMPLATES.filter(t => t.id !== 'tpl-biceps' && t.id !== 'tpl-triceps')
    if (biceps && triceps) {
      sixTemplates.push({
        id: 'tpl-arms',
        name: '手臂训练',
        items: [...biceps.items, ...triceps.items],
      })
    }

    for (const tpl of sixTemplates) {
      await saveAccountTemplate(account, {
        id: crypto.randomUUID(),
        name: tpl.name,
        items: tpl.items.map(item => ({
          ...item,
          exerciseId: idMap.get(item.exerciseId) ?? item.exerciseId,
        })),
      })
    }

    await db.meta.put({ key: 'defaults-seeded', value: 'true' })
    void syncTraining(account).catch(() => {})
    void syncResources(account, false).catch(() => {})
    return true
  } finally {
    running.delete(account)
  }
}
