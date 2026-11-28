import { AppHeader } from './components/AppHeader';
import { ContentPanel } from './components/ContentPanel';
import { FoldPanel } from './components/FoldPanel';
import { FoldPreview } from './components/FoldPreview';
import { PlanPanel } from './components/PlanPanel';
import { PressPreview } from './components/PressPreview';
import { ProofPanel } from './components/ProofPanel';
import { ProjectProvider } from './state/ProjectContext';

/** 应用主体布局（不含 Provider 与启动遮罩，便于测试注入上下文） */
export function AppLayout() {
  return (
    <div className="app-shell">
      <AppHeader />
      <main className="app-main">
        <div className="app-col app-col--left">
          <ContentPanel />
          <PlanPanel />
        </div>
        <div className="app-col app-col--right">
          <ProofPanel />
          <PressPreview />
        </div>
      </main>

      <section className="fold-workbench" aria-label="自定义折页校样工作区">
        <header className="fold-workbench__title">
          <h2>自定义折页校样</h2>
          <p>
            随题虚构网格对折协议：仅等半对折，不模拟任意折纸；逐层翻看折后正背与倒置文字，
            并可从图稿点回原纸位置。
          </p>
        </header>
        <div className="fold-workbench__grid">
          <FoldPanel />
          <FoldPreview />
        </div>
      </section>

      <footer className="app-footer">
        装订规则：每帖 8 或 12 页；每 4 个逻辑页一张双面纸；不足部分在整本正文末尾补空白。
        正面左右 P-2k / 1+2k，背面左右 2+2k / P-1-2k（k 从 0 起）。
        折页为独立虚构协议：竖折 x→2c−x、横折 y→2c−y，移动面正背互换、移动叠反转层序后压上。
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ProjectProvider>
      <AppLayout />
    </ProjectProvider>
  );
}
