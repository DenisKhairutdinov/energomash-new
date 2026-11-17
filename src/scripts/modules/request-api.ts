// A retry of the same draft reuses its ID, including after a lost SMTP/API response.
const retries = new Map<string, { id: string; createdAt: number }>()

export const submitRequest = async (data: FormData): Promise<string> => {
  const payload: Record<string, string | string[]> = {}
  for (const [key, value] of data) {
    if (typeof value !== 'string') continue
    const previous = payload[key]
    payload[key] =
      previous === undefined ? value : [...(Array.isArray(previous) ? previous : [previous]), value]
  }
  const body = JSON.stringify(payload)
  for (const [key, request] of retries) {
    if (Date.now() - request.createdAt > 15 * 60 * 1000) retries.delete(key)
  }
  if (!retries.has(body)) {
    if (retries.size >= 10) retries.delete(retries.keys().next().value!)
    retries.set(body, { id: crypto.randomUUID(), createdAt: Date.now() })
  }
  const response = await fetch(`${import.meta.env.BASE_URL}api/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Request-ID': retries.get(body)!.id },
    body,
    signal: AbortSignal.timeout(25000),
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
  retries.delete(body)
  return result.id
}
