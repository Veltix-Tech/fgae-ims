-- New Finance approval step between "forwarded" and "transfer processing"
ALTER TYPE "AllowanceStatus" ADD VALUE 'FINANCE_APPROVED' AFTER 'FORWARDED_TO_FINANCE';
ALTER TYPE "ReviewAction" ADD VALUE 'APPROVED';