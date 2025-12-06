import React, { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  fullWidth?: boolean;
  isLoading?: boolean;
  icon?: LucideIcon;
}

export const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  fullWidth = false, 
  isLoading,
  icon: Icon,
  className = '',
  ...props 
}) => {
  const baseStyle = "font-display font-bold uppercase tracking-wider py-3 px-6 rounded-sm transition-all duration-200 flex items-center justify-center gap-2 relative overflow-hidden group disabled:opacity-50 disabled:cursor-not-allowed";
  
  const variants = {
    primary: "bg-neonPink text-white hover:bg-pink-600 shadow-[0_0_15px_rgba(255,0,85,0.5)] border border-neonPink/50",
    secondary: "bg-transparent border border-neonCyan text-neonCyan hover:bg-neonCyan/10 shadow-[0_0_10px_rgba(0,229,255,0.3)]",
    danger: "bg-red-600 text-white hover:bg-red-700 border border-red-500",
    ghost: "bg-transparent text-gray-400 hover:text-white"
  };

  return (
    <button 
      className={`${baseStyle} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      disabled={isLoading || props.disabled}
      {...props}
    >
      {isLoading ? (
        <span className="animate-pulse">Loading...</span>
      ) : (
        <>
          {Icon && <Icon size={18} />}
          {children}
        </>
      )}
    </button>
  );
};

export const Card: React.FC<{ children: ReactNode; className?: string; title?: string }> = ({ children, className = '', title }) => (
  <div className={`bg-surface/80 backdrop-blur-md border border-slate-700 p-4 rounded-lg shadow-lg ${className}`}>
    {title && <h3 className="text-neonCyan font-display text-lg mb-3 tracking-wide">{title}</h3>}
    {children}
  </div>
);

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { label?: string }> = ({ label, className = '', ...props }) => (
  <div className="mb-4">
    {label && <label className="block text-slate-400 text-sm mb-1 font-mono uppercase">{label}</label>}
    <input 
      className={`w-full bg-background border border-slate-600 focus:border-neonCyan text-white px-4 py-3 rounded-sm outline-none transition-colors placeholder-slate-600 font-mono ${className}`}
      {...props}
    />
  </div>
);

export const Badge: React.FC<{ children: ReactNode; type?: 'success' | 'warning' | 'error' | 'info' }> = ({ children, type = 'info' }) => {
  const colors = {
    success: 'bg-green-500/10 text-green-400 border-green-500/30',
    warning: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
    error: 'bg-red-500/10 text-red-400 border-red-500/30',
    info: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
  };
  
  return (
    <span className={`px-2 py-0.5 rounded text-xs border ${colors[type]} font-mono uppercase tracking-tight`}>
      {children}
    </span>
  );
};

export const StatCard: React.FC<{ label: string; value: string | number; trend?: string }> = ({ label, value, trend }) => (
  <div className="bg-slate-800/50 p-3 rounded border border-slate-700">
    <div className="text-slate-400 text-xs uppercase mb-1">{label}</div>
    <div className="text-2xl font-display text-white">{value}</div>
    {trend && <div className="text-neonCyan text-xs mt-1">{trend}</div>}
  </div>
);