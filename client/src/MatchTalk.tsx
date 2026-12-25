import type { ChatMessage, Session } from './api';
import { Ask } from './Ask';
import { Chat } from './Chat';
import { TabCard, type Tab } from './TabCard';

type Props = {
  session: Session; id: number | 'demo'; live: ChatMessage[]; connected: boolean; round: number; onExpired: () => void;
};

// Fan chat and "Ask the match" share one card.
export function MatchTalk({ session, id, live, connected, round, onExpired }: Props) {
  const tabs: Tab[] = [{
    key: 'chat',
    icon: '💬',
    label: 'Fan chat',
    content: (visible) => (
      <Chat key={round} session={session} id={id} live={live} connected={connected} visible={visible} onExpired={onExpired} />
    ),
  }];
  if (session.user.role === 'fan')
    tabs.push({ key: 'ask', icon: '✨', label: 'Ask the match', content: () => <Ask session={session} id={id} onExpired={onExpired} /> });
  return <TabCard name="Chat and questions" tabs={tabs} className="h-full" />;
}
