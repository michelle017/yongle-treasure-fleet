export async function requestRoom(action, { code, credential, body } = {}) {
  const entering = action === 'create' || action === 'join';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), entering ? 20000 : 6000);
  let response, data;
  try {
    const query = code ? '?code=' + encodeURIComponent(code) : '';
    response = await fetch('/api/' + action + query, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(credential ? { 'X-Player-Token': credential } : {})
      },
      body: body && JSON.stringify(body),
      signal: controller.signal
    });
    data = await response.json();
  } catch (error) {
    if (controller.signal.aborted || [408, 504].includes(response?.status)) {
      throw new Error('服务器响应超时，请稍后重试');
    }
    if (response && (error instanceof SyntaxError || !response.ok)) {
      const message = response.ok ? '联机服务返回了无法读取的内容' : '联机服务暂时不可用';
      throw Object.assign(new Error(message), { status: response.status });
    }
    throw new Error('连接服务器失败，请稍后重试');
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    const message = [408, 504].includes(response.status)
      ? '服务器响应超时，请稍后重试'
      : data?.error || '联机请求失败，请稍后重试';
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}
