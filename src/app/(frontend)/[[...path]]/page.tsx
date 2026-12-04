import type { Metadata, Viewport } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { FormView } from '@/components/public/FormView'
import { HomeView } from '@/components/public/HomeView'
import { PositionView } from '@/components/public/PositionView'
import { ReviewsView } from '@/components/public/ReviewsView'
import { SiteHeader } from '@/components/public/SiteHeader'
import { SlidesView } from '@/components/public/SlidesView'
import { getPageView } from '@/public/getPageView'
import { metadataFor, styleKindOf, viewportFor } from '@/public/head'
import type { PageView, SlidesPageView } from '@/public/types'

// Rendered on every request until the public pages get ISR caching (Task 7).
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ path?: string[] }> }

const viewOf = async (params: Props['params']): Promise<PageView | null> => getPageView((await params).path ?? [])

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await viewOf(params)
  return view ? metadataFor(view) : {}
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  return viewportFor(styleKindOf(await viewOf(params)))
}

function PageMain({ view }: { view: Exclude<PageView, SlidesPageView> }): React.JSX.Element {
  switch (view.type) {
    case 'home':
      return <HomeView view={view} />
    case 'position':
      return <PositionView view={view} />
    case 'form':
      return <FormView view={view} />
    case 'reviews':
      return <ReviewsView view={view} />
  }
}

export default async function PublicPage({ params }: Props): Promise<React.JSX.Element> {
  const view = await viewOf(params)
  if (!view) notFound()
  // A slide page renders its own header: a tap on the slides shows and hides it.
  if (view.type === 'slides') return <SlidesView view={view} />

  return (
    <>
      <SiteHeader header={view.header} />
      <PageMain view={view} />
    </>
  )
}
