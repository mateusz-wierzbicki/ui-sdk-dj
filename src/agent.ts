import { createAgent, registerTools } from "@ui-sdk/react/agent"

/** UI SDK's agent bridge: snapshot, query and act over every named control, offered to WebMCP browsers. */
const agent = createAgent()

const unregister = registerTools(agent, { allow: () => true })
Object.assign(window, { agent })

if (import.meta.hot) import.meta.hot.dispose(unregister)

export { agent }
