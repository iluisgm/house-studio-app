import AssistantPanel from './ai/AssistantPanel'
import ChatWindow from './ai/ChatWindow'
import ClosetStudio from './closet/ClosetStudio'
import PlanEditor from './plan2d/PlanEditor'
import Scene3D from './scene/Scene3D'
import { useUI } from './store/useUI'
import CatalogPanel from './ui/CatalogPanel'
import Inspector from './ui/Inspector'
import TimeBar from './ui/TimeBar'
import ToolRail from './ui/ToolRail'
import TopBar from './ui/TopBar'

export default function App() {
  const mode = useUI((s) => s.mode)
  const view = useUI((s) => s.view)
  const assistantOpen = useUI((s) => s.assistantOpen)
  const assistantPopout = useUI((s) => s.assistantPopout)

  return (
    <div className="app">
      <TopBar />
      <div className="app-main">
        {mode === 'house' ? (
          <>
            <aside className="side">
              <CatalogPanel />
            </aside>
            {view === 'split' ? (
              <div className="viewport-split">
                <div className="viewport">
                  <PlanEditor />
                  <ToolRail />
                </div>
                <div className="viewport">
                  <Scene3D />
                  <TimeBar />
                </div>
              </div>
            ) : (
              <div className="viewport">
                {view === '2d' ? <PlanEditor /> : <Scene3D />}
                <ToolRail />
                {view === '3d' && <TimeBar />}
              </div>
            )}
            <aside className="side side-right">
              <Inspector />
            </aside>
          </>
        ) : (
          <div className="viewport">
            <ClosetStudio />
          </div>
        )}
        {assistantPopout ? (
          <ChatWindow />
        ) : (
          assistantOpen && (
            <aside className="assistant-drawer panel pop-in">
              <AssistantPanel />
            </aside>
          )
        )}
      </div>
    </div>
  )
}
