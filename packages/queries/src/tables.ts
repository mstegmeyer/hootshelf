import type { ColumnBaseConfig, ColumnDataType } from "drizzle-orm";
import type {
  BaseSQLiteDatabase,
  SQLiteColumn,
  SQLiteTable,
} from "drizzle-orm/sqlite-core";

/** Any synchronous SQLite database of Drizzle's, or a transaction on one. */
export type Database = Pick<BaseSQLiteDatabase<"sync", unknown>, "select">;

type Column<Table extends string, Data> = SQLiteColumn<
  ColumnBaseConfig<ColumnDataType, string> & {
    tableName: Table;
    data: NonNullable<Data>;
    notNull: null extends Data ? false : true;
  }
>;

/** A table with at least these columns, given by what reading a row returns. */
export type TableWith<Name extends string, Row> = SQLiteTable<{
  name: Name;
  schema: undefined;
  dialect: "sqlite";
  columns: { [Key in keyof Row & string]: Column<Name, Row[Key]> };
}> & { [Key in keyof Row & string]: Column<Name, Row[Key]> };
