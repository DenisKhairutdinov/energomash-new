export interface RefuelerConfiguration {
  prefix: string
  volume: string
  sections: string
  uvtLocation: string
}

export const refuelerModel = (config: RefuelerConfiguration): string | undefined => {
  if (config.prefix !== 'АТЗ') return
  if (!/^\d+(?:[.,]\d+)?$/.test(config.volume) || !/^\d+$/.test(config.sections)) return
  const suffix = config.uvtLocation === 'Боковое' ? '-Б' : ''
  return `${config.prefix}-${config.volume}/${config.sections}${suffix}`
}
