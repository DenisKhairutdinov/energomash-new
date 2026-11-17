export interface SemitrailerConfiguration {
  prefix: string
  volume: string
  sections: string
  suspension: string
  axleCount: string
  axle: string
  ssuHeight: string
  shape: string
  insulated: string
  openingRear?: string
}

export const semitrailerModel = (config: SemitrailerConfiguration): string | undefined => {
  if (config.prefix === 'ППЦВ') {
    if (!/^\d+(?:[.,]\d+)?$/.test(config.volume)) return
    if (!['Отсутствует', 'Имеется'].includes(config.openingRear ?? '')) return
    return `${config.prefix}-${config.volume}${config.openingRear === 'Имеется' ? '-ОД' : ''}`
  }
  if (!['ППЦ', 'ППЦН', 'ППЦТВ'].includes(config.prefix)) return
  const suspension = config.suspension.startsWith('Пнев')
    ? 'П'
    : config.suspension.startsWith('Рессор')
      ? 'Р'
      : undefined
  const height = /^(\d+)(?:\s*мм)?$/.exec(config.ssuHeight)?.[1]
  if (
    !suspension ||
    !height ||
    !/^\d+$/.test(config.axleCount) ||
    !['PLT', 'BPW'].includes(config.axle) ||
    !/^\d+(?:[.,]\d+)?$/.test(config.volume) ||
    (config.prefix === 'ППЦ' && !/^\d+$/.test(config.sections))
  )
    return

  const sections = config.prefix === 'ППЦ' ? `/${config.sections}` : ''
  const thermal =
    config.prefix !== 'ППЦ' && config.insulated && config.insulated !== 'Нет' ? 'Т' : ''
  const round = config.shape.startsWith('Круг') ? 'К' : ''
  return `${config.prefix}-${config.volume}${sections}${thermal}${round}-${suspension}${config.axleCount}-${config.axle}-${height}`
}
