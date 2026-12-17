import { createContext, useContext } from 'react';
import { DEFAULT_MESSAGES, type Messages } from './messages';

/** The words of the editor and the viewer, given by their mount. */
export const MessagesContext = createContext<Messages>(DEFAULT_MESSAGES);

export const useMessages = (): Messages => useContext(MessagesContext);
