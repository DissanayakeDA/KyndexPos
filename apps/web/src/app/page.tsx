import { redirect } from 'next/navigation';

/** The proxy sends signed-out visitors to /login first. */
export default function HomePage() {
  redirect('/dashboard');
}
