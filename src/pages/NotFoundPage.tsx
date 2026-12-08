import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { EmptyState } from '../components/ui/primitives'

export function NotFoundPage() {
  return (
    <div className="page">
      <EmptyState
        icon={Compass}
        title="Page not found"
        description="That route does not exist in AriaFlow. Return to the overview to keep managing your downloads."
        action={
          <Link to="/" className="button button--primary button--md">
            Go to overview
          </Link>
        }
      />
    </div>
  )
}
