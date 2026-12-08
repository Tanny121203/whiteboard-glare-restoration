import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'
export const buttonVariants = cva('inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss disabled:pointer-events-none disabled:opacity-45', {
  variants: { variant: { default: 'bg-moss text-white hover:bg-[#175343]', outline: 'border border-[#d6dfd9] bg-white text-ink hover:bg-[#edf3ed]', ghost: 'text-ink hover:bg-[#e8eee8]' } },
  defaultVariants: { variant: 'default' }
})
type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & {asChild?:boolean}
export const Button = React.forwardRef<HTMLButtonElement,Props>(({className,variant,asChild=false,...props},ref)=>{
  const Comp=asChild?Slot:'button'
  return <Comp ref={ref} className={cn(buttonVariants({variant}),className)} {...props}/>
})
Button.displayName='Button'
