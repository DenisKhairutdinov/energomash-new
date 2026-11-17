export const submitRequest = async (data: FormData): Promise<string> => {
  const payload: Record<string, string | string[]> = {}
  for (const [key, value] of data) {
    if (typeof value !== 'string') continue
    const previous = payload[key]
    payload[key] =
      previous === undefined ? value : [...(Array.isArray(previous) ? previous : [previous]), value]
  }
  const response = await fetch(`${import.meta.env.BASE_URL}api/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) {
    throw new Error(
      response.status === 429
        ? 'Слишком много попыток. Повторите отправку через минуту.'
        : 'Не удалось отправить заявку. Повторите попытку или свяжитесь с нами по телефону.',
    )
  }
  const result: unknown = await response.json()
  if (
    !result ||
    typeof result !== 'object' ||
    !('id' in result) ||
    typeof result.id !== 'string' ||
    !('accepted' in result) ||
    result.accepted !== true
  ) {
    throw new Error('Сервер не подтвердил приём заявки. Повторите попытку или позвоните нам.')
  }
  return result.id
}
