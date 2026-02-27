/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GripVertical, Move, RotateCcw, Settings2, Sliders, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ManualControlPanelProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode: boolean;
  speed: number;
  onSpeedChange: (val: number) => void;
  gripStrength: number;
  onGripChange: (val: number) => void;
  position: { x: number, y: number, z: number };
  onPositionChange: (axis: 'x' | 'y' | 'z', val: number) => void;
  orientation: { theta: number, phi: number };
  onOrientationChange: (axis: 'theta' | 'phi', val: number) => void;
  manualEnabled: boolean;
  onManualToggle: (enabled: boolean) => void;
}

export function ManualControlPanel({
  isOpen,
  onClose,
  isDarkMode,
  speed,
  onSpeedChange,
  gripStrength,
  onGripChange,
  position,
  onPositionChange,
  orientation,
  onOrientationChange,
  manualEnabled,
  onManualToggle
}: ManualControlPanelProps) {
  if (!isOpen) return null;

  const panelBase = isDarkMode ? "bg-slate-900/90 border-white/10 text-slate-100" : "bg-white/80 border-white/80 text-slate-800";
  const labelStyle = "text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1";
  const sliderBg = isDarkMode ? "bg-slate-800" : "bg-slate-100";

  return (
    <div className={`fixed bottom-10 left-1/2 -translate-x-1/2 w-[90%] max-w-3xl glass-panel rounded-[2.5rem] p-6 shadow-2xl z-30 border transition-all ${panelBase}`}>
      <div className="flex items-center justify-between mb-6 px-2">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl ${isDarkMode ? 'bg-indigo-500/20 text-indigo-400' : 'bg-indigo-100 text-indigo-600'}`}>
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold leading-none">Manual Control</h2>
            <p className="text-[10px] text-slate-400 font-medium mt-1 uppercase tracking-wider">Fine-tune robot & base (WASD)</p>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-bold uppercase tracking-widest ${manualEnabled ? 'text-emerald-500' : 'text-slate-400'}`}>
              {manualEnabled ? 'Active' : 'Override'}
            </span>
            <button 
              onClick={() => onManualToggle(!manualEnabled)}
              className={`w-12 h-6 rounded-full relative transition-all ${manualEnabled ? 'bg-emerald-500' : 'bg-slate-400'}`}
            >
              <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${manualEnabled ? 'left-7' : 'left-1'}`} />
            </button>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-200/20 rounded-full transition-colors text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 px-2">
        {/* Movement Speed */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-slate-400" />
            <h3 className={labelStyle}>Sim Speed</h3>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-[11px] font-mono font-bold">
              <span className="text-slate-400">MULT</span>
              <span className="text-indigo-400">{speed.toFixed(1)}x</span>
            </div>
            <input 
              type="range" min="0.1" max="10" step="0.1" 
              value={speed} 
              onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-indigo-500 bg-slate-200 dark:bg-slate-700"
            />
          </div>
        </div>

        {/* Grip Strength */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GripVertical className="w-4 h-4 text-slate-400" />
              <h3 className={labelStyle}>Gripper</h3>
            </div>
            <div className="flex gap-1">
              <button 
                onClick={() => onGripChange(255)}
                className={`px-2 py-0.5 rounded text-[8px] font-bold uppercase transition-colors ${isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
              >
                Open
              </button>
              <button 
                onClick={() => onGripChange(0)}
                className={`px-2 py-0.5 rounded text-[8px] font-bold uppercase transition-colors ${isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
              >
                Close
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-[11px] font-mono font-bold">
              <span className="text-slate-400">VAL</span>
              <span className="text-indigo-400">{gripStrength}</span>
            </div>
            <input 
              type="range" min="0" max="255" step="1" 
              value={gripStrength} 
              onChange={(e) => onGripChange(parseInt(e.target.value))}
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-indigo-500 bg-slate-200 dark:bg-slate-700"
            />
          </div>
        </div>

        {/* Arm Position */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Move className="w-4 h-4 text-slate-400" />
              <h3 className={labelStyle}>Position</h3>
            </div>
            <button 
              onClick={() => {
                onPositionChange('x', 0);
                onPositionChange('y', 0);
                onPositionChange('z', 0.45);
              }}
              className={`px-2 py-0.5 rounded text-[8px] font-bold uppercase transition-colors ${isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
            >
              Home
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {(['x', 'y', 'z'] as const).map((axis) => (
              <div key={axis} className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono font-bold">
                  <span className="text-slate-400 uppercase">{axis}</span>
                  <span className="text-indigo-400">{position[axis].toFixed(3)}</span>
                </div>
                <input 
                  type="range" 
                  min={axis === 'z' ? "0" : "-0.8"} 
                  max={axis === 'z' ? "1.0" : "0.8"} 
                  step="0.001" 
                  value={position[axis]} 
                  onChange={(e) => onPositionChange(axis, parseFloat(e.target.value))}
                  className="w-full h-1 rounded-lg appearance-none cursor-pointer accent-indigo-500 bg-slate-200 dark:bg-slate-700"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Arm Orientation (Spherical) */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-slate-400" />
              <h3 className={labelStyle}>Orientation</h3>
            </div>
            <button 
              onClick={() => {
                onOrientationChange('theta', 0);
                onOrientationChange('phi', 180);
              }}
              className={`px-2 py-0.5 rounded text-[8px] font-bold uppercase transition-colors ${isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
            >
              Down
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono font-bold">
                <span className="text-slate-400 uppercase">THETA (AZIM)</span>
                <span className="text-indigo-400">{orientation.theta.toFixed(0)}°</span>
              </div>
              <input 
                type="range" min="0" max="360" step="1" 
                value={orientation.theta} 
                onChange={(e) => onOrientationChange('theta', parseFloat(e.target.value))}
                className="w-full h-1 rounded-lg appearance-none cursor-pointer accent-indigo-500 bg-slate-200 dark:bg-slate-700"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono font-bold">
                <span className="text-slate-400 uppercase">PHI (POLAR)</span>
                <span className="text-indigo-400">{orientation.phi.toFixed(0)}°</span>
              </div>
              <input 
                type="range" min="0" max="180" step="1" 
                value={orientation.phi} 
                onChange={(e) => onOrientationChange('phi', parseFloat(e.target.value))}
                className="w-full h-1 rounded-lg appearance-none cursor-pointer accent-indigo-500 bg-slate-200 dark:bg-slate-700"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
