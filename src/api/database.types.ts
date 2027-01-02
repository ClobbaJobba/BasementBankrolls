
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "bank_changes": {
                  Row: {
                    "amount_cents": number,"asked_by": string | null,"created_at": string,"from_user": string,"id": string,"make_host": boolean,"session_id": string,"status": string,"to_user": string,"via": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"asked_by"?: string | null,"created_at"?: string,"from_user": string,"id"?: string,"make_host"?: boolean,"session_id": string,"status"?: string,"to_user": string,"via"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"asked_by"?: string | null,"created_at"?: string,"from_user"?: string,"id"?: string,"make_host"?: boolean,"session_id"?: string,"status"?: string,"to_user"?: string,"via"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_changes_asked_by_fkey"
      columns: ["asked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_changes_from_user_fkey"
      columns: ["from_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_changes_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_changes_to_user_fkey"
      columns: ["to_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"buy_in_payments": {
                  Row: {
                    "bounced": boolean,"buy_in_id": string,"created_at": string,"paid_by": string,"player_id": string,"session_id": string,"via": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bounced"?: boolean,"buy_in_id": string,"created_at"?: string,"paid_by": string,"player_id": string,"session_id": string,"via"?: string | null
                  }
                  Update: {
                    "bounced"?: boolean,"buy_in_id"?: string,"created_at"?: string,"paid_by"?: string,"player_id"?: string,"session_id"?: string,"via"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "buy_in_payments_buy_in_id_fkey"
      columns: ["buy_in_id"]
isOneToOne: true
      referencedRelation: "buy_ins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "buy_in_payments_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "buy_in_payments_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"buy_ins": {
                  Row: {
                    "amount_cents": number,"approved": boolean,"approved_by": string | null,"chip_counts": Json | null,"created_at": string,"entered_by": string | null,"id": string,"player_id": string,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"approved"?: boolean,"approved_by"?: string | null,"chip_counts"?: Json | null,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"player_id": string,"session_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"approved"?: boolean,"approved_by"?: string | null,"chip_counts"?: Json | null,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"player_id"?: string,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "buy_ins_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "buy_ins_entered_by_fkey"
      columns: ["entered_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "buy_ins_player_id_session_id_fkey"
      columns: ["player_id","session_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id","session_id"]
    }
                  ]
                },"cash_out_payments": {
                  Row: {
                    "app_cents": number,"player_id": string,"session_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_cents": number,"player_id": string,"session_id": string,"updated_at"?: string
                  }
                  Update: {
                    "app_cents"?: number,"player_id"?: string,"session_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_out_payments_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "session_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_out_payments_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"chip_stack_shares": {
                  Row: {
                    "created_at": string,"from_id": string,"id": string,"stack_id": string,"to_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_id": string,"id"?: string,"stack_id": string,"to_id": string
                  }
                  Update: {
                    "created_at"?: string,"from_id"?: string,"id"?: string,"stack_id"?: string,"to_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chip_stack_shares_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chip_stack_shares_stack_id_fkey"
      columns: ["stack_id"]
isOneToOne: false
      referencedRelation: "chip_stacks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chip_stack_shares_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"chip_stacks": {
                  Row: {
                    "chips": NonNullable<Json>,"created_at": string,"created_by": string | null,"group_id": string | null,"id": string,"name": string,"owner_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chips": NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"group_id"?: string | null,"id"?: string,"name": string,"owner_id"?: string | null
                  }
                  Update: {
                    "chips"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"group_id"?: string | null,"id"?: string,"name"?: string,"owner_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "chip_stacks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chip_stacks_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chip_stacks_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comment_likes": {
                  Row: {
                    "comment_id": string,"created_at": string,"id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_id": string,"created_at"?: string,"id"?: string,"user_id": string
                  }
                  Update: {
                    "comment_id"?: string,"created_at"?: string,"id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comment_likes_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "post_comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comment_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_limits": {
                  Row: {
                    "group_id": string,"guest_id": string | null,"host_id": string,"id": string,"limit_cents": number,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"guest_id"?: string | null,"host_id": string,"id"?: string,"limit_cents": number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "group_id"?: string,"guest_id"?: string | null,"host_id"?: string,"id"?: string,"limit_cents"?: number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_limits_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credit_limits_guest_id_fkey"
      columns: ["guest_id"]
isOneToOne: false
      referencedRelation: "group_guests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credit_limits_host_id_fkey"
      columns: ["host_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credit_limits_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"debt_payments": {
                  Row: {
                    "amount_cents": number,"batch_id": string,"confirmed": boolean,"created_at": string,"created_by": string | null,"debt_id": string,"id": string,"method": string,"payout_player_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"batch_id": string,"confirmed": boolean,"created_at"?: string,"created_by"?: string | null,"debt_id": string,"id"?: string,"method": string,"payout_player_id"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"batch_id"?: string,"confirmed"?: boolean,"created_at"?: string,"created_by"?: string | null,"debt_id"?: string,"id"?: string,"method"?: string,"payout_player_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "debt_payments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debt_payments_debt_id_fkey"
      columns: ["debt_id"]
isOneToOne: false
      referencedRelation: "debts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debt_payments_payout_player_id_fkey"
      columns: ["payout_player_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id"]
    }
                  ]
                },"debts": {
                  Row: {
                    "amount_cents": number,"created_at": string,"creditor_player_id": string | null,"debtor_player_id": string,"host_id": string | null,"id": string,"kind": string,"reminded_at": string | null,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"creditor_player_id"?: string | null,"debtor_player_id": string,"host_id"?: string | null,"id"?: string,"kind": string,"reminded_at"?: string | null,"session_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"creditor_player_id"?: string | null,"debtor_player_id"?: string,"host_id"?: string | null,"id"?: string,"kind"?: string,"reminded_at"?: string | null,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debts_creditor_player_id_fkey"
      columns: ["creditor_player_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debts_debtor_player_id_fkey"
      columns: ["debtor_player_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debts_host_id_fkey"
      columns: ["host_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debts_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"feed_seen": {
                  Row: {
                    "post_key": string,"seen_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "post_key": string,"seen_at"?: string,"user_id": string
                  }
                  Update: {
                    "post_key"?: string,"seen_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feed_seen_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"flip_logs": {
                  Row: {
                    "price_cents": number,"session_id": string,"winner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "price_cents": number,"session_id": string,"winner_id": string
                  }
                  Update: {
                    "price_cents"?: number,"session_id"?: string,"winner_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flip_logs_session_id_fkey"
      columns: ["session_id"]
isOneToOne: true
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flip_logs_winner_id_session_id_fkey"
      columns: ["winner_id","session_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id","session_id"]
    }
                  ]
                },"follows": {
                  Row: {
                    "created_at": string,"followee_id": string,"follower_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"followee_id": string,"follower_id": string,"status": string
                  }
                  Update: {
                    "created_at"?: string,"followee_id"?: string,"follower_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follows_followee_id_fkey"
      columns: ["followee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follows_follower_id_fkey"
      columns: ["follower_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"friend_requests": {
                  Row: {
                    "created_at": string,"from_id": string,"to_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_id": string,"to_id": string
                  }
                  Update: {
                    "created_at"?: string,"from_id"?: string,"to_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friend_requests_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friend_requests_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"friendships": {
                  Row: {
                    "created_at": string,"user_a": string,"user_b": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_a": string,"user_b": string
                  }
                  Update: {
                    "created_at"?: string,"user_a"?: string,"user_b"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friendships_user_a_fkey"
      columns: ["user_a"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendships_user_b_fkey"
      columns: ["user_b"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"game_kinds": {
                  Row: {
                    "created_at": string,"is_side_game": boolean,"key": string,"label": string,"live_sessions": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_side_game": boolean,"key": string,"label": string,"live_sessions"?: boolean
                  }
                  Update: {
                    "created_at"?: string,"is_side_game"?: boolean,"key"?: string,"label"?: string,"live_sessions"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"game_night_addresses": {
                  Row: {
                    "address": string,"night_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"night_id": string
                  }
                  Update: {
                    "address"?: string,"night_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_night_addresses_night_id_fkey"
      columns: ["night_id"]
isOneToOne: true
      referencedRelation: "game_nights"
      referencedColumns: ["id"]
    }
                  ]
                },"game_night_answers": {
                  Row: {
                    "answer": string,"answered_at": string,"night_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": string,"answered_at"?: string,"night_id": string,"user_id": string
                  }
                  Update: {
                    "answer"?: string,"answered_at"?: string,"night_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_night_answers_night_id_fkey"
      columns: ["night_id"]
isOneToOne: false
      referencedRelation: "game_nights"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_night_answers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"game_night_guests": {
                  Row: {
                    "guest_id": string,"held_at": string,"held_by": string,"night_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "guest_id": string,"held_at"?: string,"held_by": string,"night_id": string
                  }
                  Update: {
                    "guest_id"?: string,"held_at"?: string,"held_by"?: string,"night_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_night_guests_guest_id_fkey"
      columns: ["guest_id"]
isOneToOne: false
      referencedRelation: "group_guests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_night_guests_held_by_fkey"
      columns: ["held_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_night_guests_night_id_fkey"
      columns: ["night_id"]
isOneToOne: false
      referencedRelation: "game_nights"
      referencedColumns: ["id"]
    }
                  ]
                },"game_nights": {
                  Row: {
                    "created_at": string,"game_kind": string,"group_id": string,"host_id": string | null,"id": string,"money_mode": string,"note": string | null,"place": string | null,"preset_id": string | null,"seats": number | null,"session_id": string | null,"settings": NonNullable<Json>,"starts_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"game_kind": string,"group_id": string,"host_id"?: string | null,"id"?: string,"money_mode"?: string,"note"?: string | null,"place"?: string | null,"preset_id"?: string | null,"seats"?: number | null,"session_id"?: string | null,"settings"?: NonNullable<Json>,"starts_at": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"game_kind"?: string,"group_id"?: string,"host_id"?: string | null,"id"?: string,"money_mode"?: string,"note"?: string | null,"place"?: string | null,"preset_id"?: string | null,"seats"?: number | null,"session_id"?: string | null,"settings"?: NonNullable<Json>,"starts_at"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_nights_game_kind_fkey"
      columns: ["game_kind"]
isOneToOne: false
      referencedRelation: "game_kinds"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "game_nights_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_nights_host_id_fkey"
      columns: ["host_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_nights_preset_id_fkey"
      columns: ["preset_id"]
isOneToOne: false
      referencedRelation: "game_presets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_nights_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"game_presets": {
                  Row: {
                    "created_at": string,"created_by": string | null,"game_kind": string,"group_id": string | null,"id": string,"money_mode": string,"name": string,"owner_id": string | null,"settings": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"game_kind"?: string,"group_id"?: string | null,"id"?: string,"money_mode"?: string,"name": string,"owner_id"?: string | null,"settings"?: NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"game_kind"?: string,"group_id"?: string | null,"id"?: string,"money_mode"?: string,"name"?: string,"owner_id"?: string | null,"settings"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_presets_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_presets_game_kind_fkey"
      columns: ["game_kind"]
isOneToOne: false
      referencedRelation: "game_kinds"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "game_presets_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_presets_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"group_bans": {
                  Row: {
                    "created_at": string,"created_by": string | null,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_bans_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_bans_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_bans_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"group_follows": {
                  Row: {
                    "created_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_follows_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_follows_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"group_guests": {
                  Row: {
                    "created_at": string,"created_by": string | null,"display_name": string,"group_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"display_name": string,"group_id": string,"id"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"display_name"?: string,"group_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_guests_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_guests_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_join_requests": {
                  Row: {
                    "created_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_join_requests_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_join_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"group_members": {
                  Row: {
                    "created_at": string,"group_id": string,"public_seen_at": string | null,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"public_seen_at"?: string | null,"role"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"public_seen_at"?: string | null,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "ask_to_join": boolean,"avatar_url": string | null,"bank_difference_note": string | null,"created_at": string,"currency": string,"description": string | null,"house_rules": string | null,"id": string,"invite_token": string,"is_personal": boolean,"member_view": string,"name": string,"owner_id": string | null,"preset_editors": string,"public_since": string | null,"session_starters": string,"tiers": Json | null,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ask_to_join"?: boolean,"avatar_url"?: string | null,"bank_difference_note"?: string | null,"created_at"?: string,"currency"?: string,"description"?: string | null,"house_rules"?: string | null,"id"?: string,"invite_token": string,"is_personal"?: boolean,"member_view"?: string,"name": string,"owner_id"?: string | null,"preset_editors"?: string,"public_since"?: string | null,"session_starters"?: string,"tiers"?: Json | null,"visibility"?: string
                  }
                  Update: {
                    "ask_to_join"?: boolean,"avatar_url"?: string | null,"bank_difference_note"?: string | null,"created_at"?: string,"currency"?: string,"description"?: string | null,"house_rules"?: string | null,"id"?: string,"invite_token"?: string,"is_personal"?: boolean,"member_view"?: string,"name"?: string,"owner_id"?: string | null,"preset_editors"?: string,"public_since"?: string | null,"session_starters"?: string,"tiers"?: Json | null,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "groups_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"guest_claims": {
                  Row: {
                    "created_at": string,"group_id": string,"guest_id": string,"id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"guest_id": string,"id"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"guest_id"?: string,"id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "guest_claims_group_id_user_id_fkey"
      columns: ["group_id","user_id"]
isOneToOne: true
      referencedRelation: "group_members"
      referencedColumns: ["group_id","user_id"]
    },{
      foreignKeyName: "guest_claims_guest_id_fkey"
      columns: ["guest_id"]
isOneToOne: false
      referencedRelation: "group_guests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guest_claims_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"hidden_groups": {
                  Row: {
                    "created_at": string,"group_id": string,"id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"id"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hidden_groups_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hidden_groups_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"hidden_suggestions": {
                  Row: {
                    "created_at": string,"kind": string,"target_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"kind": string,"target_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"kind"?: string,"target_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hidden_suggestions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_accounts": {
                  Row: {
                    "updated_at": string,"user_id": string,"venmo": string | null,"zelle": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "updated_at"?: string,"user_id": string,"venmo"?: string | null,"zelle"?: string | null
                  }
                  Update: {
                    "updated_at"?: string,"user_id"?: string,"venmo"?: string | null,"zelle"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_accounts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"poker_edits": {
                  Row: {
                    "approved_by_name": string | null,"created_at": string,"edited_by": string | null,"edited_by_name": string,"entered_at": string | null,"from_name": string | null,"id": string,"kind": string,"new_cents": number | null,"old_cents": number | null,"player_id": string | null,"session_id": string,"to_name": string | null,"to_user": string | null,"was_approved": boolean | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by_name"?: string | null,"created_at"?: string,"edited_by"?: string | null,"edited_by_name": string,"entered_at"?: string | null,"from_name"?: string | null,"id"?: string,"kind": string,"new_cents"?: number | null,"old_cents"?: number | null,"player_id"?: string | null,"session_id": string,"to_name"?: string | null,"to_user"?: string | null,"was_approved"?: boolean | null
                  }
                  Update: {
                    "approved_by_name"?: string | null,"created_at"?: string,"edited_by"?: string | null,"edited_by_name"?: string,"entered_at"?: string | null,"from_name"?: string | null,"id"?: string,"kind"?: string,"new_cents"?: number | null,"old_cents"?: number | null,"player_id"?: string | null,"session_id"?: string,"to_name"?: string | null,"to_user"?: string | null,"was_approved"?: boolean | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "poker_edits_edited_by_fkey"
      columns: ["edited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poker_edits_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poker_edits_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "poker_edits_to_user_fkey"
      columns: ["to_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"post_comments": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"post_user": string | null,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"post_user"?: string | null,"session_id": string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"post_user"?: string | null,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_comments_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_comments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"post_likes": {
                  Row: {
                    "created_at": string,"post_user": string | null,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_user"?: string | null,"session_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"post_user"?: string | null,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_likes_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"preset_shares": {
                  Row: {
                    "created_at": string,"from_id": string,"id": string,"preset_id": string,"to_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_id": string,"id"?: string,"preset_id": string,"to_id": string
                  }
                  Update: {
                    "created_at"?: string,"from_id"?: string,"id"?: string,"preset_id"?: string,"to_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "preset_shares_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "preset_shares_preset_id_fkey"
      columns: ["preset_id"]
isOneToOne: false
      referencedRelation: "game_presets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "preset_shares_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"bio": string | null,"created_at": string,"deleted_at": string | null,"display_name": string,"id": string,"suggest_me": boolean,"username": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"display_name": string,"id": string,"suggest_me"?: boolean,"username": string,"visibility"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"display_name"?: string,"id"?: string,"suggest_me"?: boolean,"username"?: string,"visibility"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_settings": {
                  Row: {
                    "muted": (string)[],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "muted"?: (string)[],"user_id": string
                  }
                  Update: {
                    "muted"?: (string)[],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"push_tokens": {
                  Row: {
                    "time_zone": string,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "time_zone": string,"token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "time_zone"?: string,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"id": string,"reason": string,"reported_user_id": string | null,"reporter_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"reason": string,"reported_user_id"?: string | null,"reporter_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"reason"?: string,"reported_user_id"?: string | null,"reporter_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_reported_user_id_fkey"
      columns: ["reported_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"seasons": {
                  Row: {
                    "created_at": string,"created_by": string | null,"ends_on": string,"group_id": string,"id": string,"name": string,"starts_on": string,"time_zone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"ends_on": string,"group_id": string,"id"?: string,"name": string,"starts_on": string,"time_zone": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"ends_on"?: string,"group_id"?: string,"id"?: string,"name"?: string,"starts_on"?: string,"time_zone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "seasons_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "seasons_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"session_banks": {
                  Row: {
                    "float_cents": number,"session_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "float_cents": number,"session_id": string,"updated_at"?: string
                  }
                  Update: {
                    "float_cents"?: number,"session_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_banks_session_id_fkey"
      columns: ["session_id"]
isOneToOne: true
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"session_cohosts": {
                  Row: {
                    "added_by": string | null,"created_at": string,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"session_id": string,"user_id": string
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_cohosts_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_cohosts_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_cohosts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"session_photos": {
                  Row: {
                    "created_at": string,"id": string,"path": string,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"path": string,"session_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"path"?: string,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_photos_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_photos_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"session_players": {
                  Row: {
                    "cash_out_approved": boolean,"cash_out_approved_by": string | null,"cash_out_at": string | null,"cash_out_cents": number | null,"cash_out_chips": Json | null,"created_at": string,"display_name": string,"guest_id": string | null,"id": string,"is_live": boolean,"log": string | null,"post_title": string | null,"session_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cash_out_approved"?: boolean,"cash_out_approved_by"?: string | null,"cash_out_at"?: string | null,"cash_out_cents"?: number | null,"cash_out_chips"?: Json | null,"created_at"?: string,"display_name": string,"guest_id"?: string | null,"id"?: string,"is_live"?: boolean,"log"?: string | null,"post_title"?: string | null,"session_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "cash_out_approved"?: boolean,"cash_out_approved_by"?: string | null,"cash_out_at"?: string | null,"cash_out_cents"?: number | null,"cash_out_chips"?: Json | null,"created_at"?: string,"display_name"?: string,"guest_id"?: string | null,"id"?: string,"is_live"?: boolean,"log"?: string | null,"post_title"?: string | null,"session_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_players_cash_out_approved_by_fkey"
      columns: ["cash_out_approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_players_guest_id_fkey"
      columns: ["guest_id"]
isOneToOne: false
      referencedRelation: "group_guests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_players_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_players_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"session_results": {
                  Row: {
                    "created_at": string,"game_kind": string,"player_id": string,"result_cents": number,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"game_kind": string,"player_id": string,"result_cents": number,"session_id": string
                  }
                  Update: {
                    "created_at"?: string,"game_kind"?: string,"player_id"?: string,"result_cents"?: number,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_results_game_kind_fkey"
      columns: ["game_kind"]
isOneToOne: false
      referencedRelation: "game_kinds"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "session_results_player_id_session_id_fkey"
      columns: ["player_id","session_id"]
isOneToOne: false
      referencedRelation: "session_players"
      referencedColumns: ["id","session_id"]
    }
                  ]
                },"sessions": {
                  Row: {
                    "bank_id": string | null,"created_at": string,"created_by": string | null,"ended_at": string | null,"game_kind": string,"group_id": string,"id": string,"money_mode": string,"name": string | null,"owner_id": string | null,"preset_id": string | null,"settings": NonNullable<Json>,"started_at": string,"status": string,"tracks_debts": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "bank_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"ended_at"?: string | null,"game_kind"?: string,"group_id": string,"id"?: string,"money_mode"?: string,"name"?: string | null,"owner_id"?: string | null,"preset_id"?: string | null,"settings"?: NonNullable<Json>,"started_at"?: string,"status"?: string,"tracks_debts"?: boolean
                  }
                  Update: {
                    "bank_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"ended_at"?: string | null,"game_kind"?: string,"group_id"?: string,"id"?: string,"money_mode"?: string,"name"?: string | null,"owner_id"?: string | null,"preset_id"?: string | null,"settings"?: NonNullable<Json>,"started_at"?: string,"status"?: string,"tracks_debts"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "sessions_bank_id_fkey"
      columns: ["bank_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sessions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sessions_game_kind_fkey"
      columns: ["game_kind"]
isOneToOne: false
      referencedRelation: "game_kinds"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "sessions_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sessions_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sessions_preset_id_fkey"
      columns: ["preset_id"]
isOneToOne: false
      referencedRelation: "game_presets"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_buy_in":
{ Args: { "p_amount_cents": number,"p_chip_counts"?: Json,"p_paid_by"?: string,"p_player": string,"p_via"?: string }; Returns: {
              "amount_cents": number,
"approved": boolean,
"approved_by": string | null,
"chip_counts": Json | null,
"created_at": string,
"entered_by": string | null,
"id": string,
"player_id": string,
"session_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "buy_ins"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_group_member":
{ Args: { "p_group": string,"p_username": string }; Returns: {
              "avatar_url": string | null,
"bio": string | null,
"created_at": string,
"deleted_at": string | null,
"display_name": string,
"id": string,
"suggest_me": boolean,
"username": string,
"visibility": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_guest":
{ Args: { "p_group": string,"p_name": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"display_name": string,
"group_id": string,
"id": string
            }
                          SetofOptions: {
        from: "*"
        to: "group_guests"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_guest_to_session":
{ Args: { "p_guest": string,"p_session": string }; Returns: {
              "cash_out_approved": boolean,
"cash_out_approved_by": string | null,
"cash_out_at": string | null,
"cash_out_cents": number | null,
"cash_out_chips": Json | null,
"created_at": string,
"display_name": string,
"guest_id": string | null,
"id": string,
"is_live": boolean,
"log": string | null,
"post_title": string | null,
"session_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "session_players"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_post_comment":
{ Args: { "p_body": string,"p_key": string }; Returns: Json
                           },
"add_session_photo":
{ Args: { "p_path": string }; Returns: {
              "created_at": string,
"id": string,
"path": string,
"session_id": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "session_photos"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_shared_chip_stack":
{ Args: { "p_share": string }; Returns: {
              "chips": NonNullable<Json>,
"created_at": string,
"created_by": string | null,
"group_id": string | null,
"id": string,
"name": string,
"owner_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "chip_stacks"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_shared_preset":
{ Args: { "p_share": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"game_kind": string,
"group_id": string | null,
"id": string,
"money_mode": string,
"name": string,
"owner_id": string | null,
"settings": NonNullable<Json>
            }
                          SetofOptions: {
        from: "*"
        to: "game_presets"
        isOneToOne: true
        isSetofReturn: false
      } },
"anonymize_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"answer_bank_change":
{ Args: { "p_answer": string,"p_change": string }; Returns: undefined
                           },
"answer_debt_payment":
{ Args: { "p_batch": string,"p_yes": boolean }; Returns: undefined
                           },
"answer_game_night":
{ Args: { "p_answer": string,"p_night": string }; Returns: undefined
                           },
"approve_buy_ins":
{ Args: { "p_player": string }; Returns: number
                           },
"approve_cash_out":
{ Args: { "p_player": string }; Returns: {
              "cash_out_approved": boolean,
"cash_out_approved_by": string | null,
"cash_out_at": string | null,
"cash_out_cents": number | null,
"cash_out_chips": Json | null,
"created_at": string,
"display_name": string,
"guest_id": string | null,
"id": string,
"is_live": boolean,
"log": string | null,
"post_title": string | null,
"session_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "session_players"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_join_request":
{ Args: { "p_group": string,"p_user": string }; Returns: undefined
                           },
"ask_to_join":
{ Args: { "p_group": string }; Returns: undefined
                           },
"bankroll_series":
{ Args: { "p_friends"?: (string)[],"p_from"?: string,"p_game_kind"?: string,"p_to"?: string }; Returns: {
              "currency": string,"display_name": string,"ended_at": string,"group_id": string,"group_name": string,"is_me": boolean,"is_personal": boolean,"result_cents": number,"session_id": string,"user_id": string
            }[]
                           },
"block_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"cancel_bank_change":
{ Args: { "p_change": string }; Returns: undefined
                           },
"cancel_friend_request":
{ Args: { "p_to": string }; Returns: undefined
                           },
"cancel_game_night":
{ Args: { "p_night": string }; Returns: undefined
                           },
"cancel_join_request":
{ Args: { "p_group": string }; Returns: undefined
                           },
"change_bank":
{ Args: { "p_amount_cents"?: number,"p_make_host"?: boolean,"p_session": string,"p_to": string,"p_via"?: string }; Returns: undefined
                           },
"claim_guest":
{ Args: { "p_guest": string }; Returns: undefined
                           },
"claim_username":
{ Args: { "p_display_name": string,"p_username": string }; Returns: {
              "avatar_url": string | null,
"bio": string | null,
"created_at": string,
"deleted_at": string | null,
"display_name": string,
"id": string,
"suggest_me": boolean,
"username": string,
"visibility": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"confirm_buy_ins":
{ Args: { "p_arrived": boolean,"p_buy_ins": (string)[] }; Returns: undefined
                           },
"copy_chip_stack":
{ Args: { "p_group"?: string,"p_stack": string }; Returns: {
              "chips": NonNullable<Json>,
"created_at": string,
"created_by": string | null,
"group_id": string | null,
"id": string,
"name": string,
"owner_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "chip_stacks"
        isOneToOne: true
        isSetofReturn: false
      } },
"copy_preset":
{ Args: { "p_group"?: string,"p_preset": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"game_kind": string,
"group_id": string | null,
"id": string,
"money_mode": string,
"name": string,
"owner_id": string | null,
"settings": NonNullable<Json>
            }
                          SetofOptions: {
        from: "*"
        to: "game_presets"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_group":
{ Args: { "p_currency"?: string,"p_name": string }; Returns: {
              "ask_to_join": boolean,
"avatar_url": string | null,
"bank_difference_note": string | null,
"created_at": string,
"currency": string,
"description": string | null,
"house_rules": string | null,
"id": string,
"invite_token": string,
"is_personal": boolean,
"member_view": string,
"name": string,
"owner_id": string | null,
"preset_editors": string,
"public_since": string | null,
"session_starters": string,
"tiers": Json | null,
"visibility": string
            }
                          SetofOptions: {
        from: "*"
        to: "groups"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_group_preset":
{ Args: { "p_game_kind": string,"p_group": string,"p_money_mode"?: string,"p_name": string,"p_settings": Json }; Returns: {
              "created_at": string,
"created_by": string | null,
"game_kind": string,
"group_id": string | null,
"id": string,
"money_mode": string,
"name": string,
"owner_id": string | null,
"settings": NonNullable<Json>
            }
                          SetofOptions: {
        from: "*"
        to: "game_presets"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_preset":
{ Args: { "p_game_kind": string,"p_money_mode"?: string,"p_name": string,"p_settings": Json }; Returns: {
              "created_at": string,
"created_by": string | null,
"game_kind": string,
"group_id": string | null,
"id": string,
"money_mode": string,
"name": string,
"owner_id": string | null,
"settings": NonNullable<Json>
            }
                          SetofOptions: {
        from: "*"
        to: "game_presets"
        isOneToOne: true
        isSetofReturn: false
      } },
"decline_join_request":
{ Args: { "p_group": string,"p_user": string }; Returns: undefined
                           },
"delete_chip_stack":
{ Args: { "p_stack": string }; Returns: undefined
                           },
"delete_post_comment":
{ Args: { "p_comment": string }; Returns: undefined
                           },
"delete_preset":
{ Args: { "p_preset": string }; Returns: undefined
                           },
"delete_season":
{ Args: { "p_season": string }; Returns: undefined
                           },
"delete_session":
{ Args: { "p_session": string }; Returns: (string)[]
                           },
"dismiss_chip_stack_share":
{ Args: { "p_share": string }; Returns: undefined
                           },
"dismiss_preset_share":
{ Args: { "p_share": string }; Returns: undefined
                           },
"drop_guest_claim":
{ Args: { "p_group": string,"p_user": string }; Returns: undefined
                           },
"end_session":
{ Args: { "p_confirm_mismatch"?: boolean,"p_session": string }; Returns: {
              "bank_id": string | null,
"created_at": string,
"created_by": string | null,
"ended_at": string | null,
"game_kind": string,
"group_id": string,
"id": string,
"money_mode": string,
"name": string | null,
"owner_id": string | null,
"preset_id": string | null,
"settings": NonNullable<Json>,
"started_at": string,
"status": string,
"tracks_debts": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"feed":
{ Args: { "p_before"?: string,"p_filters"?: Json,"p_limit"?: number,"p_user"?: string,"p_view"?: string }; Returns: Json
                           },
"find_people":
{ Args: { "p_query": string }; Returns: {
              "avatar_url": string,"display_name": string,"follow_status": string,"follows_you": boolean,"mutual_count": number,"user_id": string,"username": string
            }[]
                           },
"follow_group":
{ Args: { "p_group": string,"p_on": boolean }; Returns: undefined
                           },
"follow_user":
{ Args: { "p_user": string }; Returns: string
                           },
"game_night_people":
{ Args: { "p_night": string }; Returns: {
              "answer": string,"avatar_url": string,"display_name": string,"guest_id": string,"held_by": string,"held_by_name": string,"place": number,"seated": boolean,"user_id": string,"username": string
            }[]
                           },
"group_bankroll_series":
{ Args: { "p_from"?: string,"p_game_kind"?: string,"p_group": string,"p_to"?: string }; Returns: {
              "currency": string,"display_name": string,"ended_at": string,"group_id": string,"group_name": string,"is_me": boolean,"is_personal": boolean,"person_key": string,"result_cents": number,"session_id": string,"user_id": string
            }[]
                           },
"group_board":
{ Args: { "p_from"?: string,"p_group": string,"p_to"?: string }; Returns: Json
                           },
"group_from_code":
{ Args: { "p_token": string }; Returns: Json
                           },
"group_leaderboard":
{ Args: { "p_from"?: string,"p_group": string,"p_to"?: string }; Returns: {
              "display_name": string,"game_kind": string,"result_cents": number,"sessions_played": number,"user_id": string
            }[]
                           },
"group_moments":
{ Args: { "p_from"?: string,"p_group": string,"p_to"?: string }; Returns: Json
                           },
"group_page":
{ Args: { "p_group": string }; Returns: Json
                           },
"group_seasons":
{ Args: { "p_group": string }; Returns: {
              "ends_at": string,"ends_on": string,"id": string,"leader": string,"name": string,"nights": number,"starts_at": string,"starts_on": string
            }[]
                           },
"group_ties":
{ Args: { "p_groups": (string)[] }; Returns: {
              "following_names": (string)[],"friends_following": number,"friends_of_friends": number,"friends_playing": number,"group_id": string,"is_member": boolean,"playing_names": (string)[],"via_name": string
            }[]
                           },
"guest_rivalry_sessions":
{ Args: { "p_from"?: string,"p_game_kind"?: string,"p_guest": string,"p_to"?: string }; Returns: {
              "currency": string,"ended_at": string,"group_id": string,"group_name": string,"my_result_cents": number,"session_id": string,"started_at": string,"their_result_cents": number,"title": string
            }[]
                           },
"guest_rivals":
{ Args: { "p_from"?: string,"p_game_kind"?: string,"p_to"?: string }; Returns: {
              "best_margin_cents": number,"currency": string,"display_name": string,"guest_id": string,"last_played_at": string,"losses": number,"my_net_cents": number,"sessions": number,"their_net_cents": number,"ties": number,"wins": number,"worst_margin_cents": number
            }[]
                           },
"guest_sessions":
{ Args: { "p_guest": string }; Returns: {
              "ended_at": string,"result_cents": number,"session_id": string,"title": string
            }[]
                           },
"hide_suggestion":
{ Args: { "p_kind": string,"p_target": string }; Returns: undefined
                           },
"hold_night_seat":
{ Args: { "p_guest": string,"p_night": string }; Returns: undefined
                           },
"join_session":
{ Args: { "p_session": string }; Returns: {
              "cash_out_approved": boolean,
"cash_out_approved_by": string | null,
"cash_out_at": string | null,
"cash_out_cents": number | null,
"cash_out_chips": Json | null,
"created_at": string,
"display_name": string,
"guest_id": string | null,
"id": string,
"is_live": boolean,
"log": string | null,
"post_title": string | null,
"session_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "session_players"
        isOneToOne: true
        isSetofReturn: false
      } },
"leave_group":
{ Args: { "p_group": string }; Returns: undefined
                           },
"lift_group_ban":
{ Args: { "p_group": string,"p_user": string }; Returns: undefined
                           },
"list_debts":
{ Args: { "p_group"?: string }; Returns: {
              "amount_cents": number,"can_close": boolean,"creditor_key": string,"creditor_name": string,"creditor_user": string,"currency": string,"debtor_guest": string,"debtor_key": string,"debtor_name": string,"debtor_user": string,"ended_at": string,"group_id": string,"group_name": string,"id": string,"kind": string,"left_cents": number,"mine": boolean,"payments": Json,"reminded_at": string,"session_id": string,"session_title": string
            }[]
                           },
"list_group_bans":
{ Args: { "p_group": string }; Returns: {
              "avatar_url": string,"display_name": string,"user_id": string,"username": string
            }[]
                           },
"mark_feed_seen":
{ Args: { "p_keys": (string)[] }; Returns: undefined
                           },
"member_history":
{ Args: { "p_group": string,"p_guest"?: string,"p_user"?: string }; Returns: {
              "details": Json,"ended_at": string,"results": Json,"session_id": string,"started_at": string,"title": string
            }[]
                           },
"merge_guest":
{ Args: { "p_guest": string,"p_user": string }; Returns: number
                           },
"my_game_nights":
{ Args: { "p_group"?: string,"p_night"?: string }; Returns: {
              "address": string,"can_manage": boolean,"currency": string,"game_kind": string,"group_id": string,"group_name": string,"host_id": string,"host_name": string,"id": string,"in_count": number,"money_mode": string,"my_answer": string,"my_place": number,"note": string,"place": string,"preset_id": string,"preset_name": string,"seats": number,"session_id": string,"settings": Json,"starts_at": string,"status": string
            }[]
                           },
"my_guests":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"currency": string,"display_name": string,"group_id": string,"group_name": string,"id": string,"result_cents": number,"sessions_played": number
            }[]
                           },
"my_live_session":
{ Args: Record<PropertyKey, never>; Returns: {
              "group_id": string,"group_name": string,"session_id": string,"started_at": string
            }[]
                           },
"my_people":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_url": string,"display_name": string,"follows_me": string,"i_follow": string,"user_id": string,"username": string
            }[]
                           },
"my_results":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: {
              "currency": string,"ended_at": string,"game_kind": string,"group_id": string,"group_name": string,"is_personal": boolean,"rebuys": number,"result_cents": number,"session_id": string,"stake_cents": number,"started_at": string
            }[]
                           },
"my_totals":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: {
              "currency": string,"game_kind": string,"group_id": string,"group_name": string,"is_personal": boolean,"result_cents": number
            }[]
                           },
"pay_debt":
{ Args: { "p_amount_cents": number,"p_debt": string,"p_method": string }; Returns: undefined
                           },
"people_you_may_know":
{ Args: { "p_limit"?: number }; Returns: {
              "avatar_url": string,"display_name": string,"group_name": string,"mutual_count": number,"mutual_names": (string)[],"sessions_together": number,"user_id": string,"username": string
            }[]
                           },
"post_comments":
{ Args: { "p_key": string }; Returns: Json
                           },
"profile_results":
{ Args: { "p_user": string }; Returns: {
              "currency": string,"ended_at": string,"game_kind": string,"is_personal": boolean,"rebuys": number,"result_cents": number,"session_id": string,"stake_cents": number,"started_at": string
            }[]
                           },
"profile_sessions":
{ Args: { "p_limit"?: number,"p_user": string }; Returns: Json
                           },
"profile_totals":
{ Args: { "p_user": string }; Returns: {
              "currency": string,"game_kind": string,"result_cents": number
            }[]
                           },
"profile_view":
{ Args: { "p_user": string }; Returns: Json
                           },
"public_group_seen":
{ Args: { "p_group": string }; Returns: undefined
                           },
"remind_debt":
{ Args: { "p_debt": string }; Returns: undefined
                           },
"release_night_seat":
{ Args: { "p_guest": string,"p_night": string }; Returns: undefined
                           },
"remove_buy_in":
{ Args: { "p_buy_in": string }; Returns: undefined
                           },
"remove_follower":
{ Args: { "p_follower": string }; Returns: undefined
                           },
"remove_friend":
{ Args: { "p_user": string }; Returns: undefined
                           },
"remove_group_member":
{ Args: { "p_ban"?: boolean,"p_group": string,"p_user": string }; Returns: undefined
                           },
"remove_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"remove_seat":
{ Args: { "p_player": string }; Returns: undefined
                           },
"remove_session_photo":
{ Args: { "p_photo": string }; Returns: undefined
                           },
"rename_session":
{ Args: { "p_name": string,"p_session": string }; Returns: {
              "bank_id": string | null,
"created_at": string,
"created_by": string | null,
"ended_at": string | null,
"game_kind": string,
"group_id": string,
"id": string,
"money_mode": string,
"name": string | null,
"owner_id": string | null,
"preset_id": string | null,
"settings": NonNullable<Json>,
"started_at": string,
"status": string,
"tracks_debts": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"report_user":
{ Args: { "p_reason": string,"p_user": string }; Returns: undefined
                           },
"request_to_join":
{ Args: { "p_token": string }; Returns: {
              "bank_difference_note": string,"group_id": string,"group_name": string,"house_rules": string,"status": string
            }[]
                           },
"reset_invite_token":
{ Args: { "p_group": string }; Returns: string
                           },
"respond_follow_request":
{ Args: { "p_accept": boolean,"p_follower": string }; Returns: undefined
                           },
"respond_friend_request":
{ Args: { "p_accept": boolean,"p_from": string }; Returns: undefined
                           },
"rivalry_sessions":
{ Args: { "p_from"?: string,"p_game_kind"?: string,"p_other": string,"p_to"?: string }; Returns: {
              "currency": string,"ended_at": string,"group_id": string,"group_name": string,"my_result_cents": number,"session_id": string,"started_at": string,"their_result_cents": number,"title": string
            }[]
                           },
"rivals":
{ Args: { "p_from"?: string,"p_game_kind"?: string,"p_to"?: string }; Returns: {
              "avatar_url": string,"best_margin_cents": number,"currency": string,"display_name": string,"last_played_at": string,"losses": number,"my_net_cents": number,"sessions": number,"their_net_cents": number,"ties": number,"user_id": string,"username": string,"wins": number,"worst_margin_cents": number
            }[]
                           },
"save_chip_stack":
{ Args: { "p_chips": Json,"p_name": string,"p_stack": string | null }; Returns: {
              "chips": NonNullable<Json>,
"created_at": string,
"created_by": string | null,
"group_id": string | null,
"id": string,
"name": string,
"owner_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "chip_stacks"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_flip":
{ Args: { "p_group": string,"p_name"?: string,"p_played_at": string,"p_players": (string)[],"p_price_cents": number,"p_session": string,"p_winner": string }; Returns: string
                           },
"save_group_chip_stack":
{ Args: { "p_chips": Json,"p_group": string,"p_name": string,"p_stack": string | null }; Returns: {
              "chips": NonNullable<Json>,
"created_at": string,
"created_by": string | null,
"group_id": string | null,
"id": string,
"name": string,
"owner_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "chip_stacks"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_personal_log":
{ Args: { "p_buy_in_cents": number,"p_cash_out_cents": number,"p_ended_at": string,"p_game_kind"?: string,"p_name": string,"p_note": string,"p_session": string,"p_started_at": string }; Returns: string
                           },
"save_push_token":
{ Args: { "p_time_zone": string,"p_token": string }; Returns: undefined
                           },
"save_season":
{ Args: { "p_ends_on": string,"p_group": string,"p_name": string,"p_season"?: string,"p_starts_on": string,"p_time_zone": string }; Returns: string
                           },
"schedule_game":
{ Args: { "p_address"?: string,"p_game_kind"?: string,"p_group": string,"p_money_mode"?: string,"p_note"?: string,"p_place"?: string,"p_preset"?: string,"p_seats"?: number,"p_settings"?: Json,"p_starts_at": string }; Returns: {
              "created_at": string,
"game_kind": string,
"group_id": string,
"host_id": string | null,
"id": string,
"money_mode": string,
"note": string | null,
"place": string | null,
"preset_id": string | null,
"seats": number | null,
"session_id": string | null,
"settings": NonNullable<Json>,
"starts_at": string,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "game_nights"
        isOneToOne: true
        isSetofReturn: false
      } },
"search_groups":
{ Args: { "p_query"?: string }; Returns: {
              "avatar_url": string,"followers": number,"following": boolean,"id": string,"name": string,"players": number
            }[]
                           },
"search_users":
{ Args: { "p_query": string }; Returns: {
              "display_name": string,"id": string,"username": string
            }[]
                           },
"send_friend_request":
{ Args: { "p_user": string }; Returns: string
                           },
"session_seats":
{ Args: { "p_session": string }; Returns: Json
                           },
"session_tabs":
{ Args: { "p_session": string }; Returns: {
              "limit_cents": number,"past_cents": number,"player_id": string,"taken_cents": number
            }[]
                           },
"set_ask_to_join":
{ Args: { "p_group": string,"p_on": boolean }; Returns: undefined
                           },
"set_avatar":
{ Args: { "p_path": string | null }; Returns: undefined
                           },
"set_bank_float":
{ Args: { "p_float_cents": number,"p_session": string }; Returns: undefined
                           },
"set_bio":
{ Args: { "p_bio": string }; Returns: string
                           },
"set_buy_in_paid_by":
{ Args: { "p_buy_in": string,"p_paid_by": string }; Returns: undefined
                           },
"set_cash_out":
{ Args: { "p_amount_cents": number,"p_chip_counts"?: Json,"p_player": string }; Returns: {
              "cash_out_approved": boolean,
"cash_out_approved_by": string | null,
"cash_out_at": string | null,
"cash_out_cents": number | null,
"cash_out_chips": Json | null,
"created_at": string,
"display_name": string,
"guest_id": string | null,
"id": string,
"is_live": boolean,
"log": string | null,
"post_title": string | null,
"session_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "session_players"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_cash_out_paid":
{ Args: { "p_app_cents": number,"p_player": string }; Returns: undefined
                           },
"set_cash_outs":
{ Args: { "p_cash_outs": Json,"p_session": string }; Returns: undefined
                           },
"set_cohost":
{ Args: { "p_on": boolean,"p_session": string,"p_user": string }; Returns: undefined
                           },
"set_credit_limit":
{ Args: { "p_group": string,"p_guest"?: string,"p_limit_cents": number,"p_user"?: string }; Returns: undefined
                           },
"set_group_description":
{ Args: { "p_description": string,"p_group": string }; Returns: undefined
                           },
"set_group_on_profile":
{ Args: { "p_group": string,"p_on": boolean }; Returns: undefined
                           },
"set_group_picture":
{ Args: { "p_group": string,"p_path": string | null }; Returns: undefined
                           },
"set_group_rules":
{ Args: { "p_bank_difference_note": string,"p_group": string,"p_house_rules": string }; Returns: undefined
                           },
"set_group_tiers":
{ Args: { "p_group": string,"p_tiers": Json }; Returns: undefined
                           },
"set_group_visibility":
{ Args: { "p_group": string,"p_visibility": string }; Returns: undefined
                           },
"set_member_role":
{ Args: { "p_group": string,"p_role": string,"p_user": string }; Returns: undefined
                           },
"set_member_view":
{ Args: { "p_group": string,"p_view": string }; Returns: undefined
                           },
"set_my_log":
{ Args: { "p_session": string,"p_text": string }; Returns: undefined
                           },
"set_my_post_title":
{ Args: { "p_session": string,"p_title": string }; Returns: undefined
                           },
"set_payment_accounts":
{ Args: { "p_venmo": string,"p_zelle": string }; Returns: undefined
                           },
"set_profile_visibility":
{ Args: { "p_visibility": string }; Returns: undefined
                           },
"set_push_muted":
{ Args: { "p_muted": (string)[] }; Returns: undefined
                           },
"set_session_payments":
{ Args: { "p_payments": (string)[],"p_session": string }; Returns: undefined
                           },
"set_suggest_me":
{ Args: { "p_on": boolean }; Returns: undefined
                           },
"share_chip_stack":
{ Args: { "p_friends": (string)[],"p_stack": string }; Returns: number
                           },
"share_preset":
{ Args: { "p_friends": (string)[],"p_preset": string }; Returns: number
                           },
"start_game_night":
{ Args: { "p_night": string }; Returns: {
              "bank_id": string | null,
"created_at": string,
"created_by": string | null,
"ended_at": string | null,
"game_kind": string,
"group_id": string,
"id": string,
"money_mode": string,
"name": string | null,
"owner_id": string | null,
"preset_id": string | null,
"settings": NonNullable<Json>,
"started_at": string,
"status": string,
"tracks_debts": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"start_session":
{ Args: { "p_bank"?: string,"p_game_kind"?: string,"p_group": string,"p_money_mode"?: string,"p_playing"?: boolean,"p_preset"?: string,"p_settings"?: Json }; Returns: {
              "bank_id": string | null,
"created_at": string,
"created_by": string | null,
"ended_at": string | null,
"game_kind": string,
"group_id": string,
"id": string,
"money_mode": string,
"name": string | null,
"owner_id": string | null,
"preset_id": string | null,
"settings": NonNullable<Json>,
"started_at": string,
"status": string,
"tracks_debts": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"suggested_groups":
{ Args: { "p_limit"?: number }; Returns: {
              "avatar_url": string,"followers": number,"following_names": (string)[],"friends_following": number,"friends_of_friends": number,"friends_playing": number,"id": string,"latest_photo_path": string,"latest_session_id": string,"latest_title": string,"name": string,"players": number,"playing_names": (string)[],"via_name": string
            }[]
                           },
"suggested_people":
{ Args: { "p_limit"?: number }; Returns: {
              "avatar_url": string,"display_name": string,"group_name": string,"sessions_together": number,"user_id": string,"username": string
            }[]
                           },
"take_from_payout":
{ Args: { "p_amount_cents": number,"p_player": string }; Returns: undefined
                           },
"toggle_comment_like":
{ Args: { "p_comment": string }; Returns: Json
                           },
"toggle_post_like":
{ Args: { "p_key": string }; Returns: Json
                           },
"transfer_session_owner":
{ Args: { "p_new_owner": string,"p_session": string }; Returns: {
              "bank_id": string | null,
"created_at": string,
"created_by": string | null,
"ended_at": string | null,
"game_kind": string,
"group_id": string,
"id": string,
"money_mode": string,
"name": string | null,
"owner_id": string | null,
"preset_id": string | null,
"settings": NonNullable<Json>,
"started_at": string,
"status": string,
"tracks_debts": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"unblock_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"undo_cash_out":
{ Args: { "p_player": string }; Returns: undefined
                           },
"unfollow_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"update_game_night":
{ Args: { "p_address"?: string,"p_game_kind"?: string,"p_money_mode"?: string,"p_night": string,"p_note"?: string,"p_place"?: string,"p_preset"?: string,"p_seats"?: number,"p_settings"?: Json,"p_starts_at": string }; Returns: {
              "created_at": string,
"game_kind": string,
"group_id": string,
"host_id": string | null,
"id": string,
"money_mode": string,
"note": string | null,
"place": string | null,
"preset_id": string | null,
"seats": number | null,
"session_id": string | null,
"settings": NonNullable<Json>,
"starts_at": string,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "game_nights"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_group_settings":
{ Args: { "p_currency": string,"p_group": string,"p_name": string,"p_preset_editors"?: string,"p_session_starters": string }; Returns: {
              "ask_to_join": boolean,
"avatar_url": string | null,
"bank_difference_note": string | null,
"created_at": string,
"currency": string,
"description": string | null,
"house_rules": string | null,
"id": string,
"invite_token": string,
"is_personal": boolean,
"member_view": string,
"name": string,
"owner_id": string | null,
"preset_editors": string,
"public_since": string | null,
"session_starters": string,
"tiers": Json | null,
"visibility": string
            }
                          SetofOptions: {
        from: "*"
        to: "groups"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_preset":
{ Args: { "p_money_mode"?: string,"p_name": string,"p_preset": string,"p_settings": Json }; Returns: {
              "created_at": string,
"created_by": string | null,
"game_kind": string,
"group_id": string | null,
"id": string,
"money_mode": string,
"name": string,
"owner_id": string | null,
"settings": NonNullable<Json>
            }
                          SetofOptions: {
        from: "*"
        to: "game_presets"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
