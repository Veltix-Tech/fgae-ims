import type { ChangeEvent, RefObject } from 'react'
import { UploadSimpleIcon } from '@phosphor-icons/react'
import { Button } from './Button'
import { useLocale } from '../i18n/locale'

// Mirrors RegistrationDocument.tsx so all file pickers use the shared ripple Button and Phosphor icon.
export function FileUploadButton({
  id,
  inputRef,
  accept = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg',
  ariaLabel,
  buttonLabel,
  hint,
  disabled = false,
  onChange,
}: {
  id: string
  inputRef: RefObject<HTMLInputElement | null>
  accept?: string
  ariaLabel: string
  buttonLabel?: string
  hint?: string
  disabled?: boolean
  onChange: (event: ChangeEvent<HTMLInputElement>) => void
}) {
  const { t } = useLocale()
  const label = buttonLabel ?? t('uploadChooseFile')
  const hintText = hint === undefined ? t('uploadFileHint') : hint
  const hintId = hintText ? `${id}-hint` : undefined

  return (
    <div className="file-upload-control">
      <input
        id={id}
        ref={inputRef}
        className="sr-only"
        tabIndex={-1}
        type="file"
        accept={accept}
        aria-label={ariaLabel}
        aria-describedby={hintId}
        disabled={disabled}
        onChange={onChange}
      />
      <Button
        className="secondary file-upload-trigger"
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        <UploadSimpleIcon size={18} aria-hidden="true" />
        <span>{label}</span>
      </Button>
      {hintText && <span id={hintId} className="field-hint file-upload-hint">{hintText}</span>}
    </div>
  )
}
