export default function createRpc() {
  const socket = { readyState: 0 }
  return {
    socket,
    readyState: 0,
    on() {},
    close() {},
    call() {
      return Promise.reject(new Error('websocket unavailable'))
    },
  }
}
