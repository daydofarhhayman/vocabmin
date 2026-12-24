import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'vm-btn-primary',
  secondary: 'vm-btn-secondary',
  danger: 'vm-btn-danger',
  ghost: 'vm-btn-ghost'
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] sm:min-h-[32px] px-2.5 text-xs',
  md: 'min-h-[44px] sm:min-h-[36px] px-3.5 text-sm',
  lg: 'min-h-[48px] px-4 text-sm',
  icon: 'min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] p-1.5'
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) => {
  return (
    <button
      type={type}
      className={`${VARIANT_CLASS[variant]} ${SIZE_CLASS[size]} ${className}`.trim()}
      {...props}
    />
  );
};
