import type { ValidationIssueCode } from './ValidationIssue.mjs';

/**
 * Why `upsertRelationship` would reject a relationship, as returned by `checkRelationship`. The codes are those
 * `validateModel` reports for the same problem in a stored relationship, except `unknown-access-type`.
 */
export type RelationshipIssueCode =
  | Extract<
      ValidationIssueCode,
      | 'unknown-type'
      | 'relationship-missing-source'
      | 'relationship-missing-target'
      | 'relationship-endpoint-not-allowed'
      | 'relationship-type-not-allowed'
      | 'junction-relationship-type-mismatch'
      | 'view-connection-relationship-mismatch'
      | 'duplicate-id'
    >
  | 'unknown-access-type';

export interface RelationshipIssue {
  code: RelationshipIssueCode;
  /** The message of the error `upsertRelationship` throws. */
  message: string;
}
