import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  User,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, googleAuthProvider, workspaceGoogleAuthProvider } from '../lib/firebase';

let cachedWorkspaceAccessToken: string | null = null;

interface AuthContextValue {
  user: User | null;
  idToken: string | null;
  gmailAccessToken: string | null;
  workspaceAccessToken: string | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  connectGmail: () => Promise<string | null>;
  connectWorkspace: (forceConsent?: boolean) => Promise<string | null>;
  clearGmailAccessToken: () => void;
  clearWorkspaceAccessToken: () => void;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const token = await firebaseUser.getIdToken();
          setIdToken(token);
        } catch (err) {
          console.error('Failed to read auth token:', err);
          setIdToken(null);
        }
      } else {
        setIdToken(null);
        cachedWorkspaceAccessToken = null;
        setWorkspaceAccessToken(null);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const token = await result.user.getIdToken();
      setUser(result.user);
      setIdToken(token);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
        console.error('Sign-in error:', err);
        const code = err?.code || '';
        if (code === 'auth/popup-blocked') {
          setAuthError('Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
        } else if (code === 'auth/unauthorized-domain') {
          setAuthError('This app domain is not authorized in Firebase Authentication. Ask the owner to add it in Firebase Console → Authentication → Authorized domains.');
        } else if (code === 'auth/network-request-failed') {
          setAuthError('Network error while connecting to Google sign-in. Check your connection and try again.');
        } else {
          setAuthError(`Sign-in could not be completed (${code || 'unknown error'}). Please try again.`);
        }
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const connectWorkspace = async (forceConsent = false): Promise<string | null> => {
    if (cachedWorkspaceAccessToken && !forceConsent) {
      return cachedWorkspaceAccessToken;
    }
    setIsSigningIn(true);
    setAuthError(null);
    try {
      workspaceGoogleAuthProvider.setCustomParameters({ prompt: 'consent select_account' });
      const result = await signInWithPopup(auth, workspaceGoogleAuthProvider);
      const token = await result.user.getIdToken();
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken || null;
      if (!accessToken) {
        throw new Error('Google did not return a Workspace permission token. Please try again.');
      }
      cachedWorkspaceAccessToken = accessToken;
      setWorkspaceAccessToken(accessToken);
      setUser(result.user);
      setIdToken(token);
      return accessToken;
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') {
        return null;
      }
      console.error('Workspace authorization error:', err);
      throw new Error(
        err?.message || 'Could not connect your Google Workspace account. Please try again.'
      );
    } finally {
      workspaceGoogleAuthProvider.setCustomParameters({});
      setIsSigningIn(false);
    }
  };

  const connectGmail = async (): Promise<string | null> => connectWorkspace(false);

  const clearWorkspaceAccessToken = () => {
    cachedWorkspaceAccessToken = null;
    setWorkspaceAccessToken(null);
  };

  const signOutUser = async () => {
    try {
      await signOut(auth);
      setUser(null);
      setIdToken(null);
      cachedWorkspaceAccessToken = null;
      setWorkspaceAccessToken(null);
    } catch (err) {
      console.error('Sign-out error:', err);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        idToken,
        gmailAccessToken: workspaceAccessToken,
        workspaceAccessToken,
        authReady,
        isSigningIn,
        authError,
        signInWithGoogle,
        connectGmail,
        connectWorkspace,
        clearGmailAccessToken: clearWorkspaceAccessToken,
        clearWorkspaceAccessToken,
        signOutUser,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
