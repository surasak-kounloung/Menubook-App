'use client'

import React from 'react'

import type { FormPageView } from '@/public/types'

/** The legacy evaluation form: posts its fields to Google Forms the way the legacy inline script did. */
export function FormView({ view }: { view: FormPageView }): React.JSX.Element {
  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const form = event.currentTarget
    // Google Forms sends no CORS headers: the response is opaque, so a send that reaches the network counts as recorded.
    fetch(view.actionUrl, { method: 'POST', body: new FormData(form), mode: 'no-cors' })
      .then(() => {
        alert(view.successMessage)
        form.reset()
      })
      .catch(() => {
        alert(view.errorMessage)
      })
  }

  return (
    <main className="main" style={{ paddingTop: '160px' }}>
      <section className="evaluation">
        <h1 className="evaluation-title">{view.heading}</h1>
        {/* The legacy markup has white space between the form's controls; it is part of the inline layout. */}
        <form id="googleForm" onSubmit={submit}>
          {view.fields.map((field) => (
            <React.Fragment key={field.id}>
              <label htmlFor={field.id}>{field.label}</label>{' '}
              {field.type === 'select' ? (
                <select id={field.id} name={field.name}>
                  {field.options.map((option, i) => (
                    <option key={i} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <input type="text" id={field.id} name={field.name} />
              )}{' '}
            </React.Fragment>
          ))}
          <button type="submit">{view.submitLabel}</button>
        </form>
      </section>
    </main>
  )
}
