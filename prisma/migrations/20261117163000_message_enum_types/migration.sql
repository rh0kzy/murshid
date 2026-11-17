-- Align message type/delivery_status columns with the Prisma enums
-- (migration 3 created them as TEXT; the Prisma client expects enum types).

CREATE TYPE "MessagePayloadType" AS ENUM ('text', 'audio', 'image', 'interactive', 'location', 'unsupported');
CREATE TYPE "DeliveryStatus" AS ENUM ('queued', 'sent', 'delivered', 'read', 'failed', 'blocked');

ALTER TABLE "messages" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "messages" ALTER COLUMN "type" TYPE "MessagePayloadType" USING "type"::"MessagePayloadType";
ALTER TABLE "messages" ALTER COLUMN "type" SET DEFAULT 'text';

ALTER TABLE "messages" ALTER COLUMN "delivery_status" TYPE "DeliveryStatus" USING "delivery_status"::"DeliveryStatus";
