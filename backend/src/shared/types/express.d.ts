export interface AuthenticatedActor {
  userId: string;
  sessionId: string;
  roles: string[];
  permissions?: Set<string>;
}

export interface RequestContext {
  requestId: string;
  actor?: AuthenticatedActor;
}

declare global {
  namespace Express {
    interface Request {
      context: RequestContext;
    }
  }
}
