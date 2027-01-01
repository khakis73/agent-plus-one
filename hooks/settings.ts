// この依頼に使うモデルと深さ。順に、依頼での指定、Agent +1の既定、Codexの設定に従う。
import type { EngineInterface } from 'claude-code'
import { askQuestion } from './ask'
import { request, type Client } from './client'
import type { Settings } from './turn'
import type { UI } from './ui'

/** この回だけの指定。なければ既定に従う。 */
export type Asked = Partial<Settings>

export type Model = { model: string; hidden: boolean; isDefault: boolean; defaultReasoningEffort: string; supportedReasoningEfforts: { reasoningEffort: string }[] }

/** 会話をまたいで残る。Codex本体の設定は書き換えない。 */
const KEY = 'defaults'

export async function savedDefaults($: EngineInterface): Promise<Asked> {
  const value = (await $.store.get(KEY)) as { model?: unknown; effort?: unknown } | null | undefined
  return {
    ...(typeof value?.model === 'string' && value.model ? { model: value.model } : {}),
    ...(typeof value?.effort === 'string' && value.effort ? { effort: value.effort } : {}),
  }
}

export async function listModels($: EngineInterface, client: Client): Promise<Model[]> {
  return (await request($, client, 'model/list', { includeHidden: true })).data
}

export function effortsOf(models: Model[], model: string): string[] {
  return models.find(choice => choice.model === model)?.supportedReasoningEfforts.map(option => option.reasoningEffort) ?? []
}

/** Codexのスレッドは前回の指定を引き継ぐので、省かれたものも決めて、毎回はっきり伝える。 */
export async function chooseSettings($: EngineInterface, client: Client, cwd: string, asked: Asked, models?: Model[], defaults?: Asked): Promise<Settings> {
  const { config } = await request($, client, 'config/read', { cwd, includeLayers: false })
  const saved = defaults ?? (await savedDefaults($))
  const choices = models ?? (await listModels($, client))
  const model = asked.model ?? saved.model ?? config.model ?? choices.find(choice => choice.isDefault)?.model
  if (!model) throw new Error(client.ui.noModel)
  if (asked.effort) return { model, effort: asked.effort }
  // ほかのモデル向けに選んだ深さが使えなければ、そのモデルの標準に戻す。
  const efforts = effortsOf(choices, model)
  const usual = [saved.effort, config.model_reasoning_effort].find(effort => effort && (!efforts.length || efforts.includes(effort)))
  return { model, effort: usual ?? choices.find(choice => choice.model === model)?.defaultReasoningEffort ?? null }
}

/** 既定を変える。指定がなければ、モデルと深さを順に尋ねる。途中で閉じたら何も変えない。 */
export async function changeDefaults($: EngineInterface, client: Client, cwd: string, given: Asked): Promise<string> {
  const { ui } = client
  const models = await listModels($, client)
  const saved = await savedDefaults($)
  let next: Asked = { ...saved, ...given }
  if (!given.model && !given.effort) {
    const now = await chooseSettings($, client, cwd, {}, models)
    const codex = await chooseSettings($, client, cwd, {}, models, {})
    const names = models.filter(choice => !choice.hidden).map(choice => choice.model)
    const model = await pick($, ui, ui.askModel(describeSettings(now)), ui.follow(codex.model), names, buttons(names, codex.model))
    if (model === undefined) return ui.unchanged
    next = model ? { model } : {}

    const name = model || codex.model
    const efforts = effortsOf(models, name)
    if (efforts.length) {
      const usual = (await chooseSettings($, client, cwd, { model: name }, models, {})).effort ?? ''
      const effort = await pick($, ui, ui.askEffort(name), ui.follow(usual), efforts, buttons(efforts, usual, efforts.indexOf(usual) - 1))
      if (effort === undefined) return ui.unchanged
      if (effort) next.effort = effort
    }
  }
  if (next.model && !models.some(choice => choice.model === next.model)) return `${ui.unknownModel(next.model)} ${ui.unchanged}`
  const target = await chooseSettings($, client, cwd, {}, models, next)
  const efforts = effortsOf(models, target.model)
  if (next.effort && efforts.length && !efforts.includes(next.effort)) return `${ui.unknownEffort(target.model, next.effort, efforts.join(', '))} ${ui.unchanged}`
  if (next.model || next.effort) await $.store.set(KEY, next)
  else await $.store.delete(KEY)
  return `${ui.savedDefaults(describeSettings(target))}\n\n${ui.scope}`
}

/**
 * 選択肢は4つまでで、1つはCodexの設定に従うためのもの。それと同じ値は見分けにくいので出さない。
 * 出さなかった値も質問文に載せ、入力で選べる。
 */
function buttons(all: string[], current: string, from = 0): string[] {
  const others = all.filter(name => name !== current)
  const start = Math.max(0, Math.min(from, others.length - 3))
  return others.length ? others.slice(start, start + 3) : all
}

/** 選んだ名前を返す。Codexの設定に従うなら空文字、閉じられたらundefined。 */
async function pick($: EngineInterface, ui: UI, question: string, follow: string, all: string[], shown: string[]): Promise<string | undefined> {
  const answer = (await askQuestion($, ui, `${question}\n\n${ui.choices(all.join(', '))}`, [follow, ...shown]))?.trim()
  return answer === follow ? '' : answer || undefined
}

export function describeSettings({ model, effort }: Settings): string {
  return effort ? `${model} · ${effort}` : model
}
