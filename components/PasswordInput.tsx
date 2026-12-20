'use client';

import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

/**
 * Password input with an accessible show/hide visibility toggle.
 * Padding for the eye button is applied through the `.pw-input` class.
 */
export default function PasswordInput({ className = '', ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <span className="pw-field">
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pw-input`} />
      <button
        type="button"
        className="pw-toggle"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
        tabIndex={props.disabled ? -1 : undefined}
      >
        {visible ? <FiEyeOff className="h-4 w-4" aria-hidden="true" /> : <FiEye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </span>
  );
}
