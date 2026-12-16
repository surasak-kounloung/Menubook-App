'use client'

import { Button } from '@payloadcms/ui'
import React from 'react'

import { ADMIN_ROUTE } from '@/lib/adminRoute'

/** Under the header of the reviews list: the way to the page that puts a whole book's reviews in order. */
export function ReviewOrderListButton(): React.JSX.Element {
  return (
    <Button buttonStyle="pill" el="link" margin={false} size="small" url={`${ADMIN_ROUTE}/review-order`}>
      จัดลำดับรีวิว
    </Button>
  )
}
