import type { ChatCompletionMessageParam } from 'openai/resources';
import {
  DataTypes,
  Model,
  Sequelize,
  type CreationOptional,
  type InferAttributes,
  type InferCreationAttributes,
  type NonAttribute,
} from 'sequelize';
import type { ChatPart, CommissionStatus, LeadStatus, Product } from '@fieldmate/shared';
import { config } from '../config.ts';

export const sequelize = new Sequelize(config.DATABASE_URL, {
  logging: false,
  define: { underscored: true, timestamps: false },
});

export const ID_TYPES = ['national_id', 'passport', 'alien_id'] as const;
export const TICKET_CATEGORIES = ['payment', 'product', 'app', 'other'] as const;
export const TICKET_STATUSES = ['open', 'resolved'] as const;
export const DISPUTE_ITEM_TYPES = ['sale', 'payout'] as const;

// Functions, because Sequelize mutates these objects and columns must not share one.
const id = () => ({ type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true });
const integer = () => ({ type: DataTypes.INTEGER, allowNull: false });
const text = () => ({ type: DataTypes.TEXT, allowNull: false });
const now = () => ({ type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW });

export class Agent extends Model<InferAttributes<Agent>, InferCreationAttributes<Agent>> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare phone: string;
  declare email: string;
  declare passwordHash: string;
  declare region: string;
}
Agent.init(
  { id: id(), name: text(), phone: text(), email: text(), passwordHash: text(), region: text() },
  { sequelize, tableName: 'agents' },
);

export class Lead extends Model<InferAttributes<Lead>, InferCreationAttributes<Lead>> {
  declare id: CreationOptional<number>;
  declare agentId: number;
  declare fullName: string;
  declare phone: string;
  declare ward: string;
  declare county: string;
  declare productInterest: Product;
  /** new -> kyc_pending (waiting for KYC) -> kyc_done -> customer (has paid) */
  declare status: CreationOptional<LeadStatus>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}
Lead.init(
  {
    id: id(),
    agentId: integer(),
    fullName: text(),
    phone: text(),
    ward: text(),
    county: text(),
    productInterest: text(),
    status: { ...text(), defaultValue: 'new' },
    createdAt: now(),
    updatedAt: now(),
  },
  { sequelize, tableName: 'leads', timestamps: true },
);

export class Upload extends Model<InferAttributes<Upload>, InferCreationAttributes<Upload>> {
  declare id: CreationOptional<number>;
  declare agentId: number;
  declare path: string;
  declare mimeType: string;
  declare size: number;
}
Upload.init(
  { id: id(), agentId: integer(), path: text(), mimeType: text(), size: integer() },
  { sequelize, tableName: 'uploads' },
);

export class KycRecord extends Model<
  InferAttributes<KycRecord>,
  InferCreationAttributes<KycRecord>
> {
  declare id: CreationOptional<number>;
  declare leadId: number;
  declare idType: (typeof ID_TYPES)[number];
  declare idNumber: string;
  declare dateOfBirth: string;
  declare idFrontFileId: number;
  declare idBackFileId: number;
  declare consent: boolean;
  declare status: CreationOptional<'submitted' | 'verified'>;
  declare verifiedAt: CreationOptional<Date | null>;
}
KycRecord.init(
  {
    id: id(),
    leadId: integer(),
    idType: text(),
    idNumber: text(),
    dateOfBirth: { type: DataTypes.DATEONLY, allowNull: false },
    idFrontFileId: integer(),
    idBackFileId: integer(),
    consent: { type: DataTypes.BOOLEAN, allowNull: false },
    status: { ...text(), defaultValue: 'submitted' },
    verifiedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'kyc_records' },
);

/** Money is stored in whole Kenyan shillings. */
export class Payment extends Model<InferAttributes<Payment>, InferCreationAttributes<Payment>> {
  declare id: CreationOptional<number>;
  declare leadId: number;
  declare amount: number;
  declare method: string;
  declare paidAt: Date;
  declare lead?: NonAttribute<Lead>;
}
Payment.init(
  { id: id(), leadId: integer(), amount: integer(), method: text(), paidAt: now() },
  { sequelize, tableName: 'payments' },
);

export class Commission extends Model<
  InferAttributes<Commission>,
  InferCreationAttributes<Commission>
> {
  declare id: CreationOptional<number>;
  declare agentId: number;
  declare paymentId: number;
  declare amount: number;
  declare status: CommissionStatus;
  declare earnedAt: Date;
  declare payment?: NonAttribute<Payment>;
}
Commission.init(
  {
    id: id(),
    agentId: integer(),
    paymentId: integer(),
    amount: integer(),
    status: text(),
    earnedAt: now(),
  },
  { sequelize, tableName: 'commissions' },
);

/** Holds both support tickets and disputes. Only disputes have relatedType/relatedId. */
export class Ticket extends Model<InferAttributes<Ticket>, InferCreationAttributes<Ticket>> {
  declare id: CreationOptional<number>;
  declare agentId: number;
  declare type: 'ticket' | 'dispute';
  declare category: string;
  declare subject: string;
  declare relatedType: CreationOptional<(typeof DISPUTE_ITEM_TYPES)[number] | null>;
  declare relatedId: CreationOptional<number | null>;
  declare description: string;
  declare status: CreationOptional<(typeof TICKET_STATUSES)[number]>;
  /** T-1001 for tickets, D-1002 for disputes. Derived from the id, so never stored. */
  declare reference: CreationOptional<string>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}
Ticket.init(
  {
    id: id(),
    agentId: integer(),
    type: text(),
    category: text(),
    subject: text(),
    relatedType: DataTypes.TEXT,
    relatedId: DataTypes.INTEGER,
    description: text(),
    status: { ...text(), defaultValue: 'open' },
    reference: {
      type: DataTypes.VIRTUAL(DataTypes.STRING, ['id', 'type']),
      get() {
        return `${this.type === 'ticket' ? 'T' : 'D'}-${this.id}`;
      },
    },
    createdAt: now(),
    updatedAt: now(),
  },
  { sequelize, tableName: 'tickets', timestamps: true },
);

export class Conversation extends Model<
  InferAttributes<Conversation>,
  InferCreationAttributes<Conversation>
> {
  declare id: CreationOptional<number>;
  declare agentId: number;
  declare title: CreationOptional<string>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}
Conversation.init(
  {
    id: id(),
    agentId: integer(),
    title: { ...text(), defaultValue: 'New chat' },
    createdAt: now(),
    updatedAt: now(),
  },
  { sequelize, tableName: 'conversations', timestamps: true },
);

/** One message of a conversation, as the model saw it and as the user saw it. Ordered by id. */
export class ChatEvent extends Model<
  InferAttributes<ChatEvent>,
  InferCreationAttributes<ChatEvent>
> {
  declare id: CreationOptional<number>;
  declare conversationId: number;
  declare role: 'user' | 'agent';
  /** The exact message for the model, so a conversation can be continued as it was. */
  declare payload: ChatCompletionMessageParam;
  /** What appeared in the chat. Empty for messages only the model sees, like tool results. */
  declare display: ChatPart[];
  declare createdAt: CreationOptional<Date>;
}
ChatEvent.init(
  {
    id: id(),
    conversationId: integer(),
    role: text(),
    payload: { type: DataTypes.JSONB, allowNull: false },
    display: { type: DataTypes.JSONB, allowNull: false },
    createdAt: now(),
  },
  { sequelize, tableName: 'chat_events' },
);

Payment.belongsTo(Lead, { as: 'lead', foreignKey: 'leadId' });
Commission.belongsTo(Payment, { as: 'payment', foreignKey: 'paymentId' });
