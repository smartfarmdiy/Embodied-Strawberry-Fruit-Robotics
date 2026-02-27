/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


interface RobotSelectorProps {
  gizmoStats: { pos: string, rot: string } | null;
  isDarkMode: boolean;
  detectedCount: number;
  activeFilter: string;
}

/**
 * RobotSelector
 * Overlay displaying current robot info and detection stats.
 */
export function RobotSelector({ gizmoStats, isDarkMode, detectedCount, activeFilter }: RobotSelectorProps) {
  const panelStyle = isDarkMode ? "bg-slate-900/80 border-white/10 text-slate-100 shadow-slate-900/20" : "bg-white/70 border-white/80 text-slate-800 shadow-slate-100/10";
  const labelStyle = isDarkMode ? "text-slate-400" : "text-slate-400";
  const valueStyle = isDarkMode ? "text-slate-300" : "text-slate-600";

  return (
    <div className="absolute top-10 left-1/2 -translate-x-1/2 min-[660px]:left-10 min-[660px]:translate-x-0 z-20 flex flex-col gap-4">
      <div className={`glass-panel px-8 py-5 rounded-[2rem] min-w-[240px] shadow-2xl ${panelStyle}`}>
        <h1 className="text-xl font-bold tracking-tight leading-none text-center">SMARTFARMDIY | SMART AI</h1>
      </div>

      <div className="flex gap-3">
        {gizmoStats && (
          <div className={`glass-card px-5 py-3 rounded-2xl flex flex-col gap-2 shadow-sm flex-1 ${isDarkMode ? 'bg-slate-800/60 border-white/5' : 'bg-white/40 border-white/50'}`}>
            <div className="font-mono text-[9px] space-y-0.5">
              <p className="flex justify-between gap-4"><span className={labelStyle}>POSITION:</span> <span className={`${valueStyle} font-semibold`}>{gizmoStats.pos}</span></p>
              <p className="flex justify-between gap-4"><span className={labelStyle}>ROTATION:</span> <span className={`${valueStyle} font-semibold`}>{gizmoStats.rot}</span></p>
            </div>
          </div>
        )}

        {detectedCount > 0 && (
          <div className={`glass-card px-5 py-3 rounded-2xl flex flex-col justify-center shadow-sm min-w-[120px] ${isDarkMode ? 'bg-indigo-900/40 border-indigo-500/20' : 'bg-indigo-50/60 border-indigo-200'}`}>
            <div className="text-center">
              <p className={`text-[8px] font-bold uppercase tracking-widest mb-0.5 ${isDarkMode ? 'text-indigo-300' : 'text-indigo-500'}`}>
                {activeFilter === 'all' ? 'Total' : activeFilter} Detected
              </p>
              <p className={`text-2xl font-black leading-none ${isDarkMode ? 'text-white' : 'text-indigo-700'}`}>
                {detectedCount}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
