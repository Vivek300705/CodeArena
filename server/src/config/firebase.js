import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

let firebaseAuth = null;

try {
  // For verifyIdToken, we only strictly need the projectId, 
  // we do not need the full private key service account JSON!
  firebaseAuth = getAuth(initializeApp({
    projectId: "codearena-ca8e1"
  }));
  console.log('Firebase Admin SDK initialized successfully for token verification.');
} catch (error) {
  console.error('Error initializing Firebase Admin SDK:', error);
}

export { firebaseAuth };
