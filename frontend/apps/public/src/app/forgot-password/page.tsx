'use client';

import React from 'react';
import { ForgotPasswordOtpFlow } from '@cfm/ui/OtpAuthFlows';

export default function PublicForgotPasswordPage() {
  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
      <ForgotPasswordOtpFlow portalLabel="Patron Account Recovery" loginHref="/login" />
    </div>
  );
}
